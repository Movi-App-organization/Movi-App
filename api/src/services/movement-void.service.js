import { AppError } from '../utils/AppError.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { MOVEMENT_ROLES } from '../constants/permissions.js';
import { withTransaction } from '../config/db.js';
import * as movementsRepository from '../repositories/movements.repository.js';
import * as productsRepository from '../repositories/products.repository.js';
import * as variantsRepository from '../repositories/variants.repository.js';
import * as stockService from './stock.service.js';
import { hydrateMovement } from './movements.service.js';

const PRODUCT_FIELDS = ['name', 'categoryId', 'active'];
const VARIANT_FIELDS = ['price', 'code', 'active'];

function assertCanVoid(movement, role) {
  if (!movement) {
    throw AppError.notFound();
  }

  const allowedRoles = MOVEMENT_ROLES[movement.type];
  if (!allowedRoles) {
    throw AppError.conflict('Anular este tipo de movimiento todavía no está soportado', 'VOID_NOT_SUPPORTED', {
      type: movement.type,
    });
  }
  if (!allowedRoles.includes(role)) {
    throw AppError.forbidden('No tenés permisos para esta acción');
  }
  if (movement.status === 'voided') {
    throw AppError.conflict('El movimiento ya está anulado', 'ALREADY_VOIDED');
  }
}

// Map variantId -> delta que deshace el efecto del movimiento sobre el stock.
function inverseStockDeltas(movement, items) {
  const deltas = new Map();
  const add = (variantId, delta) => deltas.set(variantId, (deltas.get(variantId) ?? 0) + delta);

  // En stock_in y product_edit los items sumaron stock; en stock_out lo restaron.
  const sign = movement.type === MOVEMENT_TYPES.STOCK_OUT ? 1 : -1;
  for (const item of items) {
    add(item.variantId, sign * item.quantity);
  }

  if (movement.type === MOVEMENT_TYPES.PRODUCT_EDIT) {
    for (const change of movement.details?.stockChanges ?? []) {
      add(change.variantId, -change.delta);
    }
  }

  return deltas;
}

// Compara cada campo editado con su valor actual. Sin `before` no se puede restaurar
// (queda en notReverted); si el valor actual ya no es el que dejó la edición, es un conflicto.
function planFields({ entity, id, changes, current, allowedFields }) {
  const restore = {};
  const conflicts = [];
  const notReverted = [];

  for (const field of allowedFields) {
    const change = changes?.[field];
    if (change === undefined) continue;

    if (change?.before === undefined) {
      notReverted.push({ entity, id, field });
    } else if (current[field] !== change.after) {
      conflicts.push({
        entity,
        id,
        field,
        reason: 'CHANGED_LATER',
        expected: change.after,
        current: current[field],
      });
    } else {
      restore[field] = change.before;
    }
  }

  return { restore, conflicts, notReverted };
}

async function findTakenCodes(variantPlans, businessId, conn) {
  const releasing = new Set(variantPlans.filter((plan) => plan.restore.code !== undefined).map((plan) => plan.id));
  const conflicts = [];

  for (const { id, restore } of variantPlans) {
    if (restore.code === undefined) continue;

    const owner = await variantsRepository.findByCode(restore.code, businessId, conn);
    // Si el dueño actual también recupera su código anterior en esta anulación, lo libera.
    if (owner && owner.id !== id && !releasing.has(owner.id)) {
      conflicts.push({
        entity: 'variant',
        id,
        field: 'code',
        reason: 'CODE_TAKEN',
        restoreTo: restore.code,
        takenByVariantId: owner.id,
      });
    }
  }

  return conflicts;
}

// Orden de bloqueo: el movimiento ya está bloqueado -> producto -> variantes por id.
async function planProductEdit(movement, stockVariantIds, businessId, conn) {
  const details = movement.details ?? {};
  const updated = details.variantsUpdated ?? [];
  const addedIds = (details.variantsAdded ?? []).map((variant) => variant.variantId);

  const product = await productsRepository.findByIdForUpdate(details.productId, businessId, conn);
  if (!product) {
    throw AppError.conflict('El producto de esta edición no existe', 'EDIT_CONFLICT');
  }

  const variantIds = [...new Set([...stockVariantIds, ...updated.map((v) => v.variantId), ...addedIds])];
  const variants = await variantsRepository.findByIdsForUpdate(variantIds, businessId, conn);
  const variantsById = new Map(variants.map((variant) => [variant.id, variant]));

  const productPlan = planFields({
    entity: 'product',
    id: product.id,
    changes: details.changes,
    current: product,
    allowedFields: PRODUCT_FIELDS,
  });

  const variantPlans = updated.map(({ variantId, changes }) => ({
    id: variantId,
    ...planFields({
      entity: 'variant',
      id: variantId,
      changes,
      current: variantsById.get(variantId) ?? {},
      allowedFields: VARIANT_FIELDS,
    }),
  }));

  const conflicts = [
    ...productPlan.conflicts,
    ...variantPlans.flatMap((plan) => plan.conflicts),
    ...(await findTakenCodes(variantPlans, businessId, conn)),
  ];
  const notReverted = [...productPlan.notReverted, ...variantPlans.flatMap((plan) => plan.notReverted)];

  return { productId: product.id, productRestore: productPlan.restore, variantPlans, addedIds, conflicts, notReverted };
}

async function applyProductEdit(plan, businessId, conn) {
  await productsRepository.updateFields(plan.productId, businessId, plan.productRestore, conn);

  // En orden inverso al de la edición: si una variante tomó el código que otra liberó,
  // primero hay que soltarlo.
  for (const { id, restore } of [...plan.variantPlans].reverse()) {
    if (restore.price !== undefined) await variantsRepository.updatePrice(id, businessId, restore.price, conn);
    if (restore.code !== undefined) await variantsRepository.updateCode(id, businessId, restore.code, conn);
    if (restore.active !== undefined) await variantsRepository.updateActive(id, businessId, restore.active, conn);
  }

  // Las variantes que creó la edición no se borran: quedan inactivas.
  for (const variantId of plan.addedIds) {
    await variantsRepository.updateActive(variantId, businessId, false, conn);
  }
}

export async function voidMovement({ businessId, id: userId, role }, movementId, reason) {
  return withTransaction(async (conn) => {
    const movement = await movementsRepository.findByIdForUpdate(movementId, businessId, conn);
    assertCanVoid(movement, role);

    const items = await movementsRepository.findItemsByMovementId(movementId, businessId, conn);
    const deltas = inverseStockDeltas(movement, items);

    const edit =
      movement.type === MOVEMENT_TYPES.PRODUCT_EDIT
        ? await planProductEdit(movement, [...deltas.keys()], businessId, conn)
        : null;

    const { planned, insufficient } = await stockService.planDeltas(conn, businessId, deltas);
    const conflicts = edit?.conflicts ?? [];

    if (conflicts.length > 0 || insufficient.length > 0) {
      const details = { insufficientStock: insufficient, conflicts };
      if (conflicts.length > 0) {
        throw AppError.conflict('No se puede anular: hay cambios posteriores', 'EDIT_CONFLICT', details);
      }
      throw AppError.conflict('Stock insuficiente', 'INSUFFICIENT_STOCK', details);
    }

    await stockService.applyPlanned(conn, businessId, planned);
    if (edit) {
      await applyProductEdit(edit, businessId, conn);
    }
    await movementsRepository.markVoided(movementId, businessId, { userId, reason }, conn);

    const notReverted = edit?.notReverted ?? [];
    return {
      ...(await hydrateMovement(businessId, movementId, conn)),
      partial: notReverted.length > 0,
      notReverted,
    };
  });
}
