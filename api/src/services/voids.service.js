import { AppError } from '../utils/AppError.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { withTransaction } from '../config/db.js';
import * as movementsRepository from '../repositories/movements.repository.js';
import * as productsRepository from '../repositories/products.repository.js';
import * as variantsRepository from '../repositories/variants.repository.js';
import * as usersRepository from '../repositories/users.repository.js';
import * as stockService from './stock.service.js';
import * as movementsService from './movements.service.js';

// sale y return se suman cuando exista el módulo de ventas.
const SUPPORTED_TYPES = new Set([
  MOVEMENT_TYPES.STOCK_IN,
  MOVEMENT_TYPES.STOCK_OUT,
  MOVEMENT_TYPES.PRODUCT_CREATE,
  MOVEMENT_TYPES.PRODUCT_EDIT,
]);

const PRODUCT_FIELDS = ['name', 'categoryId', 'active'];
const VARIANT_FIELDS = ['price', 'code', 'active'];

const uniqueSorted = (ids) => [...new Set(ids)].sort((a, b) => a - b);

// Lo que el movimiento le hizo al stock: Map variantId -> delta con signo.
// Anular aplica el inverso; recuperar lo aplica de nuevo.
function stockEffect(movement, items) {
  const effect = new Map();
  const add = (variantId, delta) => effect.set(variantId, (effect.get(variantId) ?? 0) + delta);

  const sign = movement.type === MOVEMENT_TYPES.STOCK_OUT ? -1 : 1;
  for (const item of items) {
    add(item.variantId, sign * item.quantity);
  }

  // En una edición, los ajustes de variantes existentes viven en details (con signo) y el
  // stock inicial de las variantes agregadas, en los items.
  if (movement.type === MOVEMENT_TYPES.PRODUCT_EDIT) {
    for (const change of movement.details?.stockChanges ?? []) {
      add(change.variantId, change.delta);
    }
  }

  return effect;
}

// Orden de bloqueo: el movimiento ya está bloqueado -> productos por id -> variantes por id.
async function lockAffected(movement, items, businessId, conn) {
  const details = movement.details ?? {};

  const productIds = uniqueSorted(
    [...items.map((item) => item.productId), details.productId].filter((id) => id !== undefined),
  );
  await productsRepository.findByIdsForUpdate(productIds, businessId, conn);

  const variantIds = uniqueSorted([
    ...items.map((item) => item.variantId),
    ...[details.stockChanges, details.variantsUpdated, details.variantsAdded, details.variants].flatMap((list) =>
      (list ?? []).map((entry) => entry.variantId),
    ),
  ]);
  await variantsRepository.findByIdsForUpdate(variantIds, businessId, conn);

  return productIds;
}

async function assertTypeRules(action, movement, productIds, businessId, conn) {
  const { id, type, details } = movement;

  if (action === 'restore' && type !== MOVEMENT_TYPES.PRODUCT_CREATE) {
    for (const productId of productIds) {
      if (await movementsRepository.isProductCreationVoided(businessId, productId, conn)) {
        throw AppError.conflict(
          'La creación del producto está anulada: recuperala primero',
          'PRODUCT_VOIDED',
          { productId },
        );
      }
    }
  }

  if (action === 'void' && type === MOVEMENT_TYPES.PRODUCT_CREATE) {
    if (await movementsRepository.hasOtherActiveMovements(businessId, details.productId, id, conn)) {
      throw AppError.conflict('El producto tiene otros movimientos activos', 'PRODUCT_IN_USE', {
        productId: details.productId,
      });
    }
  }

  if (type === MOVEMENT_TYPES.PRODUCT_EDIT) {
    if (await movementsRepository.hasLaterActiveEdit(businessId, details.productId, id, conn)) {
      throw AppError.conflict(
        'Solo se puede anular o recuperar la última edición activa del producto',
        'NOT_LATEST_EDIT',
        { productId: details.productId },
      );
    }
  }
}

// Toma de cada cambio el lado pedido ('before' al anular, 'after' al recuperar).
// Los campos que no lo tienen guardado se informan en `missing`.
function pickValues(changes, fields, side) {
  const values = {};
  const missing = [];

  for (const field of fields) {
    const change = changes?.[field];
    if (change === undefined) continue;

    if (change?.[side] === undefined) {
      missing.push(field);
    } else {
      values[field] = change[side];
    }
  }

  return { values, missing };
}

async function applyProductCreate(action, details, businessId, conn) {
  const active = action === 'restore';

  await productsRepository.updateFields(details.productId, businessId, { active }, conn);
  for (const { variantId } of details.variants) {
    await variantsRepository.updateActive(variantId, businessId, active, conn);
  }
}

async function applyProductEdit(action, details, businessId, conn) {
  const side = action === 'void' ? 'before' : 'after';
  const notReverted = [];

  const product = pickValues(details.changes, PRODUCT_FIELDS, side);
  await productsRepository.updateFields(details.productId, businessId, product.values, conn);
  notReverted.push(...product.missing.map((field) => ({ entity: 'product', id: details.productId, field })));

  // Si en la edición una variante tomó el código que otra liberó, al anular hay que
  // recorrerlas en orden inverso.
  const updated = details.variantsUpdated ?? [];
  const ordered = action === 'void' ? [...updated].reverse() : updated;

  for (const { variantId, changes } of ordered) {
    const { values, missing } = pickValues(changes, VARIANT_FIELDS, side);
    if (values.price !== undefined) await variantsRepository.updatePrice(variantId, businessId, values.price, conn);
    if (values.code !== undefined) await variantsRepository.updateCode(variantId, businessId, values.code, conn);
    if (values.active !== undefined) {
      await variantsRepository.updateActive(variantId, businessId, values.active, conn);
    }
    notReverted.push(...missing.map((field) => ({ entity: 'variant', id: variantId, field })));
  }

  // Las variantes que creó la edición no se borran: se desactivan o reactivan.
  for (const { variantId } of details.variantsAdded ?? []) {
    await variantsRepository.updateActive(variantId, businessId, action === 'restore', conn);
  }

  return notReverted;
}

async function changeStatus(action, { businessId, id: userId }, movementId, reason) {
  // READ COMMITTED: las validaciones tienen que ver lo que otra anulación o recuperación
  // haya confirmado mientras esta esperaba los bloqueos.
  return withTransaction(
    async (conn) => {
      const movement = await movementsRepository.findByIdForUpdate(movementId, businessId, conn);
      if (!movement) {
        throw AppError.notFound();
      }
      if (!SUPPORTED_TYPES.has(movement.type)) {
        throw AppError.conflict('Anular este tipo de movimiento todavía no está soportado', 'VOID_NOT_SUPPORTED', {
          type: movement.type,
        });
      }
      if (action === 'void' && movement.status === 'voided') {
        throw AppError.conflict('El movimiento ya está anulado', 'ALREADY_VOIDED');
      }
      if (action === 'restore' && movement.status === 'active') {
        throw AppError.conflict('El movimiento no está anulado', 'NOT_VOIDED');
      }

      const items = await movementsRepository.findItemsByMovementId(movementId, businessId, conn);
      const productIds = await lockAffected(movement, items, businessId, conn);
      await assertTypeRules(action, movement, productIds, businessId, conn);

      const sign = action === 'void' ? -1 : 1;
      const deltas = new Map([...stockEffect(movement, items)].map(([variantId, delta]) => [variantId, sign * delta]));
      const { planned, insufficient } = await stockService.planDeltas(conn, businessId, deltas);
      if (insufficient.length > 0) {
        throw AppError.conflict('Stock insuficiente', 'INSUFFICIENT_STOCK', { insufficientStock: insufficient });
      }
      await stockService.applyPlanned(conn, businessId, planned);

      let notReverted = [];
      if (movement.type === MOVEMENT_TYPES.PRODUCT_CREATE) {
        await applyProductCreate(action, movement.details, businessId, conn);
      } else if (movement.type === MOVEMENT_TYPES.PRODUCT_EDIT) {
        notReverted = await applyProductEdit(action, movement.details, businessId, conn);
      }

      // DATETIME no guarda milisegundos: se usa el mismo instante en la columna y en la auditoría.
      const at = new Date();
      at.setMilliseconds(0);

      if (action === 'void') {
        await movementsRepository.markVoided(movementId, businessId, { userId, reason, at }, conn);
      } else {
        await movementsRepository.markActive(movementId, businessId, conn);
      }

      // Recuperar borra los voided_*, así que la historia completa queda en details.audit.
      const user = await usersRepository.findById(userId, conn);
      const entry = { action, at: at.toISOString(), by: { id: userId, name: user.name }, reason: reason ?? null };
      await movementsRepository.updateDetails(
        movementId,
        businessId,
        { ...movement.details, audit: [...(movement.details?.audit ?? []), entry] },
        conn,
      );

      const detail = await movementsService.hydrateMovement(businessId, movementId, conn);
      return action === 'void' ? { ...detail, partial: notReverted.length > 0, notReverted } : detail;
    },
    { readCommitted: true },
  );
}

export function voidMovement(user, movementId, reason) {
  return changeStatus('void', user, movementId, reason);
}

export function restoreMovement(user, movementId, reason) {
  return changeStatus('restore', user, movementId, reason);
}

export function listTrash(businessId, filters) {
  return movementsService.search(businessId, { ...filters, status: 'voided' });
}
