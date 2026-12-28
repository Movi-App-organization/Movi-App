import { AppError } from '../utils/AppError.js';
import { toCents } from '../utils/money.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { withTransaction } from '../config/db.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as productsRepository from '../repositories/products-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as usersRepository from '../repositories/users-repository.js';
import * as salesRepository from '../repositories/sales-repository.js';
import * as paymentsRepository from '../repositories/payments-repository.js';
import * as returnsRepository from '../repositories/returns-repository.js';
import * as purchasesRepository from '../repositories/purchases-repository.js';
import * as purchasePaymentsRepository from '../repositories/purchase-payments-repository.js';
import * as purchasesService from './purchases-service.js';
import * as stockService from './stock-service.js';
import * as movementsService from './movements-service.js';
import * as paymentsService from './payments-service.js';
import { saleNumber, returnNumber } from './sales-service.js';
import { buildSoldLines, validateReturnItems } from './returns-service.js';
import { stockEffect } from '../utils/stock-effect.js';

const SUPPORTED_TYPES = new Set([
  MOVEMENT_TYPES.STOCK_IN,
  MOVEMENT_TYPES.STOCK_OUT,
  MOVEMENT_TYPES.PRODUCT_CREATE,
  MOVEMENT_TYPES.PRODUCT_EDIT,
  MOVEMENT_TYPES.SALE,
  MOVEMENT_TYPES.RETURN,
]);

const PRODUCT_FIELDS = ['name', 'categoryId', 'active'];
const VARIANT_FIELDS = ['code', 'active'];

const uniqueSorted = (ids) => [...new Set(ids)].sort((a, b) => a - b);

// `details` de SALE_HAS_RETURNS y EXCHANGE_SALE: las devoluciones que bloquean la operación.
const returnRefs = (ids) => ids.map((id) => ({ id, ref: returnNumber(id) }));

// Orden de bloqueo: las cabeceras (movimiento/venta y cobros) ya están bloqueadas ->
// productos por id -> variantes por id.
async function lockAffected(movement, items, businessId, conn) {
  const details = movement.details ?? {};

  const productIds = uniqueSorted(
    [...items.map((item) => item.productId), details.productId].filter((id) => id !== undefined),
  );
  const products = await productsRepository.findByIdsForUpdate(productIds, businessId, conn);

  // Una edición puede dejar inactivo el producto o una variante: para controlar el stock se bloquean
  // todas sus variantes, no solo las que la edición tocó.
  const siblings =
    movement.type === MOVEMENT_TYPES.PRODUCT_EDIT
      ? await variantsRepository.findByProductIds([details.productId], businessId, conn)
      : [];

  const variantIds = uniqueSorted([
    ...siblings.map((variant) => variant.id),
    ...items.map((item) => item.variantId),
    ...[details.stockChanges, details.variantsUpdated, details.variantsAdded, details.variants].flatMap((list) =>
      (list ?? []).map((entry) => entry.variantId),
    ),
  ]);
  const variants = await variantsRepository.findByIdsForUpdate(variantIds, businessId, conn);

  return { productIds, products, variants };
}

// Con un producto dado de baja no se anula ni recupera nada que lo incluya. El alta anulada también
// deja active = false, pero tiene sus propias reglas (PRODUCT_VOIDED y recuperar el alta).
async function assertProductsActive(products, businessId, conn) {
  const inactive = [];
  for (const product of products) {
    if (product.active) continue;
    if (await movementsRepository.isProductCreationVoided(businessId, product.id, conn)) continue;
    inactive.push({ productId: product.id, name: product.name });
  }
  if (inactive.length > 0) {
    throw AppError.conflict(
      'El producto está dado de baja. Reactivalo desde Productos para anular o recuperar sus movimientos.',
      'PRODUCT_INACTIVE',
      inactive,
    );
  }
}

// Anular o recuperar no puede mover stock de una variante dada de baja: quedaría escondido.
// `variants`: las ya bloqueadas. Las ediciones no pasan por acá (anular la que la dio de baja la reactiva).
// `pendingIds`: encargos sin entregar que la recuperación volvería a dejar pendientes (no mueven stock).
async function assertVariantsActive(variants, deltas, businessId, conn, pendingIds = new Set()) {
  const inactive = variants.filter((v) => !v.active && (deltas.get(v.id) || pendingIds.has(v.id)));
  if (inactive.length > 0) {
    throw await stockService.inactiveVariantsError(
      conn,
      businessId,
      inactive,
      'La variante está dada de baja. Reactivala desde Editar producto.',
    );
  }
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

  if (action === 'void' && type === MOVEMENT_TYPES.SALE) {
    const returnIds = await movementsRepository.findActiveReturnIds(businessId, id, conn);
    if (returnIds.length > 0) {
      throw AppError.conflict('Anulá primero sus devoluciones', 'SALE_HAS_RETURNS', returnRefs(returnIds));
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

const MONEY_UPDATES = [
  ['price', variantsRepository.updatePrice],
  ['cost', variantsRepository.updateCost],
];

// ¿El movimiento fijó este valor? Un ingreso siempre fija el costo y el precio, aunque sean iguales a
// los que había. Una edición guarda solo lo que cambió.
function setsField(type, change) {
  if (change === undefined) return false;
  return change.before !== change.after || type === MOVEMENT_TYPES.STOCK_IN;
}

// Costo y precio al anular o recuperar. Manda el último movimiento activo que los fijó:
// - si hay uno posterior a este, no se tocan, y se informa lo que este había cambiado;
// - si no, al recuperar vale el de este movimiento y al anular, el del último activo anterior. Si no
//   queda ninguno, el original: lo que había antes del primer cambio.
async function applyMoneyChanges(action, movement, businessId, conn) {
  const variantsUpdated = movement.details?.variantsUpdated ?? [];
  if (variantsUpdated.length === 0) return [];

  const variantIds = uniqueSorted(variantsUpdated.map((entry) => entry.variantId));
  const variants = await variantsRepository.findByIdsForUpdate(variantIds, businessId, conn);
  const productIds = uniqueSorted(variants.map((variant) => variant.productId));
  // Se lee con las variantes ya bloqueadas: ve lo último que confirmó cualquier otra operación.
  const history = await movementsRepository.findCostAndPriceHistory(businessId, productIds, variantIds, conn);
  const notReverted = [];

  for (const { variantId, changes } of variantsUpdated) {
    for (const [field, update] of MONEY_UPDATES) {
      const change = changes?.[field];
      if (!setsField(movement.type, change)) continue;

      const setters = history.flatMap((entry) => {
        const found = entry.details?.variantsUpdated?.find((v) => v.variantId === variantId)?.changes?.[field];
        if (!setsField(entry.type, found)) return [];
        return [{ id: entry.id, active: entry.status === 'active', before: found.before, after: found.after }];
      });
      const others = setters.filter((setter) => setter.active && setter.id !== movement.id);

      let value;
      if (!others.some((setter) => setter.id > movement.id)) {
        value = action === 'restore' ? change.after : (others.at(-1)?.after ?? setters[0].before);
      }

      if (value === undefined) {
        if (change.before !== change.after) notReverted.push({ entity: 'variant', id: variantId, field });
        continue;
      }
      await update(variantId, businessId, value, conn);
    }
  }

  return notReverted;
}

async function applyProductEdit(action, movement, businessId, conn) {
  const { details } = movement;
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
    if (values.code !== undefined) await variantsRepository.updateCode(variantId, businessId, values.code, conn);
    if (values.active !== undefined) {
      await variantsRepository.updateActive(variantId, businessId, values.active, conn);
    }
    notReverted.push(...missing.map((field) => ({ entity: 'variant', id: variantId, field })));
  }
  notReverted.push(...(await applyMoneyChanges(action, movement, businessId, conn)));

  // Las variantes que creó la edición no se borran: se desactivan o reactivan.
  for (const { variantId } of details.variantsAdded ?? []) {
    await variantsRepository.updateActive(variantId, businessId, action === 'restore', conn);
  }

  return notReverted;
}

// Bloquea los cobros que la operación va a tocar y devuelve sus ids: al anular, los activos;
// al recuperar, solo los que se anularon junto con la venta.
async function lockSalePayments(action, movement, businessId, conn) {
  if (action === 'void') {
    return paymentsRepository.findActiveIdsBySaleForUpdate(movement.id, businessId, conn);
  }

  const ids = movement.details?.voidedPaymentIds ?? [];
  await paymentsRepository.lockByIds(ids, movement.id, businessId, conn);
  return ids;
}

// Al anular, paid_amount y payment_status quedan como estaban; al recuperar se recalculan.
async function applySalePayments(action, sale, paymentIds, { businessId, userId, at }, conn) {
  if (action === 'void') {
    const reason = `Anulación de la venta ${saleNumber(sale.id)}`;
    await paymentsRepository.markVoidedMany(paymentIds, businessId, { userId, reason, at }, conn);
    return;
  }

  await paymentsRepository.reactivateMany(paymentIds, sale.id, businessId, conn);
  await paymentsService.recalculate(businessId, sale, conn);
}

// La compra ya está bloqueada: nadie más puede cambiar sus pagos.
async function purchasePaymentIdsFor(action, movement, businessId, conn) {
  if (action === 'void') {
    return purchasePaymentsRepository.findActiveIdsForUpdate(movement.id, businessId, conn);
  }
  return movement.details?.voidedPurchasePaymentIds ?? [];
}

// Igual que en ventas: al anular, lo pagado queda como estaba; al recuperar se recalcula.
async function applyPurchasePayments(action, purchase, ids, { businessId, userId, at }, conn) {
  if (action === 'void') {
    const reason = `Anulación de la compra ${purchasesService.purchaseNumber(purchase.id)}`;
    await purchasePaymentsRepository.markVoidedMany(ids, businessId, { userId, reason, at }, conn);
    return;
  }
  await purchasePaymentsRepository.reactivateMany(ids, purchase.id, businessId, conn);
  await purchasesService.recalculate(businessId, purchase.id, conn);
}

// Marca el estado, y deja la entrada en details.audit. Recuperar borra los voided_*, así que la
// historia completa queda en details.audit.
async function finalizeStatus(conn, action, { businessId, id: userId }, movement, reason, at, extraDetails = {}) {
  if (action === 'void') {
    await movementsRepository.markVoided(movement.id, businessId, { userId, reason, at }, conn);
  } else {
    await movementsRepository.markActive(movement.id, businessId, conn);
  }

  const user = await usersRepository.findById(userId, conn);
  const entry = { action, at: at.toISOString(), by: { id: userId, name: user.name }, reason: reason ?? null };
  const details = { ...movement.details, ...extraDetails, audit: [...(movement.details?.audit ?? []), entry] };
  await movementsRepository.updateDetails(movement.id, businessId, details, conn);
}

// Anula o recupera una devolución y, si fue un cambio, la venta del reemplazo. Orden de bloqueo:
// TODAS las cabeceras (devolución, venta original, venta y movimiento del cambio, sus cobros) ->
// productos por id -> variantes por id. El stock de ambas se planifica junto y se aplica una vez.
async function changeReturnInTransaction(conn, action, user, movement, reason) {
  const { businessId, id: userId } = user;
  const isVoid = action === 'void';

  const saleId = await returnsRepository.findSaleId(movement.id, businessId, conn);
  const original = await salesRepository.findByIdForUpdate(saleId, businessId, conn);
  if (!original) {
    throw AppError.notFound();
  }
  if (!isVoid && original.status === 'voided') {
    throw AppError.conflict('La venta original está anulada', 'SALE_VOIDED');
  }

  let exchange = null;
  const exchangeSaleId = movement.details?.exchangeSaleId ?? null;
  if (exchangeSaleId) {
    const sale = await salesRepository.findByIdForUpdate(exchangeSaleId, businessId, conn);
    const exchangeMovement = await movementsRepository.findByIdForUpdate(exchangeSaleId, businessId, conn);
    if (!sale || !exchangeMovement) {
      throw AppError.notFound();
    }
    if (isVoid && exchangeMovement.status === 'voided') {
      throw AppError.conflict('La venta del cambio ya está anulada', 'ALREADY_VOIDED');
    }
    if (!isVoid && exchangeMovement.status === 'active') {
      throw AppError.conflict('La venta del cambio no está anulada', 'NOT_VOIDED');
    }

    const paymentIds = await lockSalePayments(action, exchangeMovement, businessId, conn);
    exchange = { sale, movement: exchangeMovement, paymentIds };
  }

  if (isVoid && exchange) {
    const returnIds = await movementsRepository.findActiveReturnIds(businessId, exchangeSaleId, conn);
    if (returnIds.length > 0) {
      throw AppError.conflict(
        'Anulá primero las devoluciones de la venta del cambio',
        'SALE_HAS_RETURNS',
        returnRefs(returnIds),
      );
    }
  }

  const items = await movementsRepository.findItemsByMovementId(movement.id, businessId, conn);
  if (!isVoid) {
    // Pudo haber otras devoluciones mientras tanto: se vuelve a validar contra las activas.
    const saleItems = await movementsRepository.findItemsByMovementId(saleId, businessId, conn);
    const returnedByVariant = await returnsRepository.returnedQuantitiesBySale(saleId, businessId, conn);
    validateReturnItems(items, buildSoldLines(saleItems, toCents(original.total)), returnedByVariant);
  }
  const exchangeItems = exchange
    ? await movementsRepository.findItemsByMovementId(exchangeSaleId, businessId, conn)
    : [];

  const allItems = [...items, ...exchangeItems];
  const productIds = uniqueSorted(allItems.map((item) => item.productId));
  const products = await productsRepository.findByIdsForUpdate(productIds, businessId, conn);
  const variants = await variantsRepository.findByIdsForUpdate(
    uniqueSorted(allItems.map((item) => item.variantId)),
    businessId,
    conn,
  );
  await assertProductsActive(products, businessId, conn);

  if (!isVoid) {
    for (const productId of productIds) {
      if (await movementsRepository.isProductCreationVoided(businessId, productId, conn)) {
        throw AppError.conflict('La creación del producto está anulada: recuperala primero', 'PRODUCT_VOIDED', {
          productId,
        });
      }
    }
  }

  // Un solo mapa con el efecto de la devolución y el del cambio: se netean entre sí.
  const sign = isVoid ? -1 : 1;
  const deltas = new Map();
  const effects = [stockEffect(movement, items)];
  if (exchange) effects.push(stockEffect({ type: MOVEMENT_TYPES.SALE }, exchangeItems));
  for (const effect of effects) {
    for (const [variantId, delta] of effect) {
      deltas.set(variantId, (deltas.get(variantId) ?? 0) + sign * delta);
    }
  }
  await assertVariantsActive(variants, deltas, businessId, conn);
  const { planned, insufficient } = await stockService.planDeltas(conn, businessId, deltas);
  if (insufficient.length > 0) {
    throw await stockService.insufficientStockError(conn, businessId, insufficient);
  }
  await stockService.applyPlanned(conn, businessId, planned);

  const at = new Date();
  at.setMilliseconds(0);

  if (exchange) {
    await applySalePayments(action, exchange.sale, exchange.paymentIds, { businessId, userId, at }, conn);
    await finalizeStatus(
      conn,
      action,
      user,
      exchange.movement,
      reason,
      at,
      isVoid ? { voidedPaymentIds: exchange.paymentIds } : {},
    );
  }
  await finalizeStatus(conn, action, user, movement, reason, at);

  const detail = await movementsService.hydrateMovement(businessId, movement.id, conn);
  return { ...detail, partial: false, notReverted: [] };
}

// Anula o recupera dentro de una transacción ya abierta, que tiene que ser READ COMMITTED:
// las validaciones deben ver lo que otra operación haya confirmado mientras esperaban un bloqueo.
// No valida EXCHANGE_SALE: eso lo hace el endpoint.
async function changeStatusInTransaction(conn, action, user, movementId, reason) {
  const { businessId, id: userId } = user;
  // Si es una venta, esto bloquea venta y movimiento con la misma consulta que usan cobrar y
  // entregar, así todos toman los bloqueos en el mismo orden. Si no lo es, devuelve null.
  const sale = await salesRepository.findByIdForUpdate(movementId, businessId, conn);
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

  if (movement.type === MOVEMENT_TYPES.RETURN) {
    return changeReturnInTransaction(conn, action, user, movement, reason);
  }

  const paymentIds = sale ? await lockSalePayments(action, movement, businessId, conn) : [];
  const purchase =
    movement.type === MOVEMENT_TYPES.STOCK_IN
      ? await purchasesRepository.findByIdForUpdate(movementId, businessId, conn)
      : null;
  const purchasePaymentIds = purchase ? await purchasePaymentIdsFor(action, movement, businessId, conn) : [];
  const items = await movementsRepository.findItemsByMovementId(movementId, businessId, conn);
  const { productIds, products, variants } = await lockAffected(movement, items, businessId, conn);
  await assertProductsActive(products, businessId, conn);
  await assertTypeRules(action, movement, productIds, businessId, conn);

  const sign = action === 'void' ? -1 : 1;
  const deltas = new Map([...stockEffect(movement, items)].map(([variantId, delta]) => [variantId, sign * delta]));
  if (movement.type !== MOVEMENT_TYPES.PRODUCT_EDIT && movement.type !== MOVEMENT_TYPES.PRODUCT_CREATE) {
    const undelivered = action === 'restore' ? items.filter((item) => item.isBackorder && !item.isDelivered) : [];
    const pendingIds = new Set(undelivered.map((item) => item.variantId));
    await assertVariantsActive(variants, deltas, businessId, conn, pendingIds);
  }
  const { planned, insufficient } = await stockService.planDeltas(conn, businessId, deltas);
  if (insufficient.length > 0) {
    throw await stockService.insufficientStockError(conn, businessId, insufficient);
  }
  await stockService.applyPlanned(conn, businessId, planned);

  // DATETIME no guarda milisegundos: se usa el mismo instante en las columnas y en la auditoría.
  const at = new Date();
  at.setMilliseconds(0);

  let notReverted = [];
  if (movement.type === MOVEMENT_TYPES.PRODUCT_CREATE) {
    await applyProductCreate(action, movement.details, businessId, conn);
  } else if (movement.type === MOVEMENT_TYPES.PRODUCT_EDIT) {
    notReverted = await applyProductEdit(action, movement, businessId, conn);
    const { productId } = movement.details;
    await stockService.assertDeactivationAllowed(conn, businessId, productId, {
      active: products.find((product) => product.id === productId).active,
      variants: variants.filter((variant) => variant.productId === productId),
    });
  } else if (movement.type === MOVEMENT_TYPES.STOCK_IN) {
    notReverted = await applyMoneyChanges(action, movement, businessId, conn);
    if (purchase) await applyPurchasePayments(action, purchase, purchasePaymentIds, { businessId, userId, at }, conn);
  } else if (sale) {
    await applySalePayments(action, sale, paymentIds, { businessId, userId, at }, conn);
  }

  const extraDetails = {
    ...(sale && action === 'void' ? { voidedPaymentIds: paymentIds } : {}),
    ...(purchase && action === 'void' ? { voidedPurchasePaymentIds: purchasePaymentIds } : {}),
  };
  await finalizeStatus(conn, action, user, movement, reason, at, extraDetails);

  const detail = await movementsService.hydrateMovement(businessId, movementId, conn);
  return { ...detail, partial: notReverted.length > 0, notReverted };
}

// Para anular o recuperar una venta desde otra operación (la devolución que generó un cambio),
// en su misma transacción. `conn` tiene que venir de withTransaction con readCommitted.
async function changeSaleInTransaction(conn, action, user, saleId, reason) {
  const sale = await salesRepository.findByIdForUpdate(saleId, user.businessId, conn);
  if (!sale) {
    throw AppError.notFound();
  }
  return changeStatusInTransaction(conn, action, user, saleId, reason);
}

export function voidSaleInTransaction(conn, user, saleId, reason) {
  return changeSaleInTransaction(conn, 'void', user, saleId, reason);
}

export function restoreSaleInTransaction(conn, user, saleId, reason) {
  return changeSaleInTransaction(conn, 'restore', user, saleId, reason);
}

// La venta de un cambio solo se anula o recupera a través de su devolución.
async function assertNotExchangeSale(action, businessId, movementId, conn) {
  const sale = await salesRepository.findByIdForUpdate(movementId, businessId, conn);
  // Si el estado no corresponde, que responda ALREADY_VOIDED o NOT_VOIDED.
  const expectedStatus = action === 'void' ? 'active' : 'voided';
  if (sale?.status !== expectedStatus) return;

  // Anular lo bloquea solo una devolución activa; recuperar, cualquiera.
  const returnIds = await movementsRepository.findExchangeReturnIds(
    businessId,
    movementId,
    { activeOnly: action === 'void' },
    conn,
  );
  if (returnIds.length > 0) {
    const message = action === 'void' ? 'Anulá la devolución que la generó' : 'Recuperá la devolución que la generó';
    throw AppError.conflict(message, 'EXCHANGE_SALE', returnRefs(returnIds));
  }
}

// Lo que usan los endpoints.
function changeStatus(action, user, movementId, reason) {
  return withTransaction(
    async (conn) => {
      await assertNotExchangeSale(action, user.businessId, movementId, conn);
      return changeStatusInTransaction(conn, action, user, movementId, reason);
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
  return movementsService.search(businessId, { ...filters, status: 'voided' }, { stockDelta: true });
}
