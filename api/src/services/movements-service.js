import { AppError } from '../utils/AppError.js';
import { normalizePrice, toCents, fromCents } from '../utils/money.js';
import { MOVEMENT_TYPES, BUSINESS_UTC_OFFSET } from '../constants/enums.js';
import { withTransaction, pool } from '../config/db.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as productsRepository from '../repositories/products-repository.js';
import * as salesRepository from '../repositories/sales-repository.js';
import { purchaseTotals } from '../utils/purchase-costs.js';
import { stockEffect } from '../utils/stock-effect.js';
import * as stockService from './stock-service.js';
import * as purchasesService from './purchases-service.js';
import { derivePaymentStatus } from './sales-service.js';
import { movementRef } from '../utils/refs.js';
import { productActiveChange } from '../utils/product-active.js';
import { deliverySummary, withNames } from '../utils/pending-delivery.js';

function invalidReference(message, details) {
  return new AppError(message, 422, 'INVALID_REFERENCE', details);
}

async function loadVariantsForItems(businessId, items, conn) {
  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const rows = await variantsRepository.findByIdsWithProductActive(variantIds, businessId, conn);
  const byId = new Map(rows.map((row) => [row.id, row]));

  const missing = variantIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw invalidReference('Algunas variantes no pertenecen al negocio', { variantIds: missing });
  }

  return byId;
}

function assertAllActive(items, variantsById) {
  const inactive = items
    .map((item) => item.variantId)
    .filter((variantId) => {
      const variant = variantsById.get(variantId);
      return !variant.active || !variant.productActive;
    });

  if (inactive.length > 0) {
    throw new AppError('No se pueden comprar variantes inactivas', 422, 'VARIANT_INACTIVE', {
      variantIds: [...new Set(inactive)],
    });
  }
}

export async function hydrateMovement(businessId, movementId, conn = pool) {
  const movement = await movementsRepository.findById(movementId, businessId, conn);
  if (!movement) return null;

  const items = await movementsRepository.findItemsByMovementId(movementId, businessId, conn);
  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const values =
    variantIds.length > 0 ? await variantsRepository.findValuesByVariantIds(variantIds, businessId, conn) : [];

  const valuesByVariant = new Map();
  for (const row of values) {
    const list = valuesByVariant.get(row.variantId) ?? [];
    list.push({ attributeId: row.attributeId, value: row.value });
    valuesByVariant.set(row.variantId, list);
  }

  return {
    ...movement,
    items: items.map((item) => ({ ...item, values: valuesByVariant.get(item.variantId) ?? [] })),
  };
}

// Lo que devuelven ingreso y egreso: el movimiento completo más `ref` (C-0058 / E-0013) y `units`
// (total de unidades, siempre positivo; el signo + o − lo pone quien lo muestra).
async function stockMovementResponse(businessId, movementId, conn) {
  const movement = await hydrateMovement(businessId, movementId, conn);
  return {
    ...movement,
    ref: movementRef(movement.type, movement.id),
    units: movement.items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

// Deja en cada variante el costo y el precio del ingreso. Devuelve los anteriores y los nuevos, con el
// mismo formato que la edición de producto, para el historial y para poder anular.
async function updateCostsAndPrices(businessId, items, conn) {
  const ids = items.map((item) => item.variantId);
  const variants = await variantsRepository.findByIdsForUpdate(ids, businessId, conn);
  const byId = new Map(variants.map((variant) => [variant.id, variant]));

  const updated = [];
  for (const item of items) {
    const current = byId.get(item.variantId);
    const cost = { before: current.cost, after: item.finalCost };
    const price = { before: current.price, after: item.price ?? current.price };

    if (cost.after !== cost.before) {
      await variantsRepository.updateCost(item.variantId, businessId, cost.after, conn);
    }
    if (price.after !== price.before) {
      await variantsRepository.updatePrice(item.variantId, businessId, price.after, conn);
    }
    updated.push({ variantId: item.variantId, changes: { cost, price } });
  }
  return updated;
}

export async function stockIn(businessId, userId, data) {
  return withTransaction(async (conn) => {
    const movementId = await insertStockIn(conn, businessId, userId, data);
    return stockMovementResponse(businessId, movementId, conn);
  });
}

// El ingreso dentro de la transacción de quien llama. Con `recordPurchase: false` no se registran datos de
// pago (la importación carga stock que ya se tiene, no una deuda).
export async function insertStockIn(
  conn,
  businessId,
  userId,
  { reason, items, extraCosts = [], supplierName, payment, recordPurchase = true },
) {
  const variantsById = await loadVariantsForItems(businessId, items, conn);
  assertAllActive(items, variantsById);

  const purchaseItems = items.map((item) => ({
    ...item,
    unitPrice: normalizePrice(item.unitCost),
    price: item.price !== undefined ? normalizePrice(item.price) : undefined,
  }));
  const normalizedExtras = extraCosts.map((cost) => ({ ...cost, amount: normalizePrice(cost.amount) }));
  const { goodsTotal, extraPerUnit, finalCosts } = purchaseTotals(purchaseItems, normalizedExtras);
  const normalizedItems = purchaseItems.map((item, index) => ({ ...item, finalCost: finalCosts[index] }));

  // Se bloquean antes de crear el movimiento: así el orden de los ids es el orden real de los cambios.
  // Y se vuelve a validar con producto y variantes bloqueados: pudo darse de baja mientras esperaba.
  const locked = await variantsRepository.findForSaleForUpdate(items.map((item) => item.variantId), businessId, conn);
  assertAllActive(items, new Map(locked.map((row) => [row.id, row])));

  const movementId = await movementsRepository.create(
    { businessId, userId, type: MOVEMENT_TYPES.STOCK_IN, reason: reason ?? null, details: null },
    conn,
  );

  await movementsRepository.createItems(
    businessId,
    movementId,
    normalizedItems.map((item) => ({ variantId: item.variantId, quantity: item.quantity, unitPrice: item.unitPrice })),
    conn,
  );
  if (recordPurchase) {
    await purchasesService.register(conn, {
      businessId, userId, movementId, goodsTotal, supplierName, payment, extraCosts: normalizedExtras,
    });
  }

  const stockChanges = await stockService.increase(conn, businessId, items);
  // increase ya bloqueó estas variantes: el costo y el precio leídos acá son los vigentes.
  const variantsUpdated = await updateCostsAndPrices(businessId, normalizedItems, conn);

  await movementsRepository.updateDetails(
    movementId,
    businessId,
    {
      stockChanges: stockChanges.map((change) => ({ ...change, delta: change.after - change.before })),
      variantsUpdated,
      extraPerUnit,
    },
    conn,
  );

  return movementId;
}

export async function stockOut(businessId, userId, { reason, items }) {
  return withTransaction(async (conn) => {
    await loadVariantsForItems(businessId, items, conn);

    const movementId = await movementsRepository.create(
      { businessId, userId, type: MOVEMENT_TYPES.STOCK_OUT, reason, details: null },
      conn,
    );

    await movementsRepository.createItems(
      businessId,
      movementId,
      items.map((item) => ({ variantId: item.variantId, quantity: item.quantity, unitPrice: null })),
      conn,
    );

    const stockChanges = await stockService.decrease(conn, businessId, items);

    await movementsRepository.updateDetails(
      movementId,
      businessId,
      { stockChanges: stockChanges.map((change) => ({ ...change, delta: change.after - change.before })) },
      conn,
    );

    return stockMovementResponse(businessId, movementId, conn);
  });
}

export function resolveDateRange(from, to) {
  const fromUtc = from ? new Date(`${from}T00:00:00${BUSINESS_UTC_OFFSET}`) : undefined;
  let toUtc;
  if (to) {
    const toStart = new Date(`${to}T00:00:00${BUSINESS_UTC_OFFSET}`);
    toUtc = new Date(toStart.getTime() + 24 * 60 * 60 * 1000);
  }
  return { fromUtc, toUtc };
}

// Pesos con signo ("-5000.00"). Los montos de la base son strings de dos decimales.
export const signedMoney = (cents) => (cents < 0 ? `-${fromCents(-cents)}` : fromCents(cents));

// Diferencia de una devolución, con signo: positivo si se cobró (cambio más caro), negativo si se
// reintegró plata, 0 si no hubo diferencia. La venta del cambio queda con total = lo que se cobra.
function returnAmount(details, exchangeTotals) {
  const refund = toCents(details?.refundAmount ?? '0.00');
  const charged = details?.exchangeSaleId ? toCents(exchangeTotals.get(details.exchangeSaleId) ?? '0.00') : 0;
  return signedMoney(charged - refund);
}

// Texto corto de la fila: el primer producto y "+N más". Altas y ediciones: el producto.
function rowDetail(row, items, names, productNames) {
  const isProductMovement = row.type === MOVEMENT_TYPES.PRODUCT_CREATE || row.type === MOVEMENT_TYPES.PRODUCT_EDIT;
  if (!isProductMovement && items.length > 0) {
    const first = names.get(items[0].variantId) ?? `Variante ${items[0].variantId}`;
    return items.length > 1 ? `${first} +${items.length - 1} más` : first;
  }
  return productNames.get(row.details?.productId) ?? row.details?.name ?? '';
}

function rowUnits(row, items) {
  if (row.type === MOVEMENT_TYPES.PRODUCT_EDIT) {
    return (row.details?.stockChanges ?? []).reduce((sum, change) => sum + change.delta, 0) +
      items.reduce((sum, item) => sum + item.quantity, 0);
  }
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

// Lo que pasaría con el stock al recuperar el movimiento: [{ variantId, name, delta }].
function restoreStockDelta(row, items, itemsByMovement, names) {
  const effects = [stockEffect(row, items)];
  const exchangeId = row.type === MOVEMENT_TYPES.RETURN ? row.details?.exchangeSaleId : null;
  if (exchangeId) {
    effects.push(stockEffect({ type: MOVEMENT_TYPES.SALE }, itemsByMovement.get(exchangeId) ?? []));
  }

  const total = new Map();
  for (const effect of effects) {
    for (const [variantId, delta] of effect) total.set(variantId, (total.get(variantId) ?? 0) + delta);
  }
  return [...total]
    .filter(([, delta]) => delta !== 0)
    .map(([variantId, delta]) => ({ variantId, name: names.get(variantId) ?? `Variante ${variantId}`, delta }));
}

function purchaseDebt({ total, paidAmount }) {
  const totalCents = toCents(total);
  const paidCents = toCents(paidAmount);
  return {
    total: fromCents(totalCents),
    balance: fromCents(totalCents - paidCents),
    paymentStatus: derivePaymentStatus(paidCents, totalCents),
  };
}

// Historial y papelera. Cantidad fija de consultas por página: el listado, los ítems de todas las
// filas, los nombres de variantes y productos y los totales de los cambios, sin una consulta por fila.
// `stockDelta` (papelera): el efecto que tendría recuperar cada movimiento.
export async function search(businessId, filters, { stockDelta = false } = {}) {
  const { from, to, ...rest } = filters;
  const { fromUtc, toUtc } = resolveDateRange(from, to);

  const { total, rows, periodTotal } = await movementsRepository.search(businessId, { ...rest, fromUtc, toUtc });

  const exchangeIds = rows.filter((row) => row.type === MOVEMENT_TYPES.RETURN && row.details?.exchangeSaleId)
    .map((row) => row.details.exchangeSaleId);
  const itemsByMovement = await movementsRepository.findItemsByMovementIds(businessId, [
    ...rows.map((row) => row.id),
    ...(stockDelta ? exchangeIds : []),
  ]);

  const variantIds = new Set();
  for (const row of rows) {
    const items = itemsByMovement.get(row.id) ?? [];
    if (items[0]) variantIds.add(items[0].variantId);
    if (row.sale) items.filter((item) => !item.isDelivered).forEach((item) => variantIds.add(item.variantId));
    if (stockDelta) {
      items.forEach((item) => variantIds.add(item.variantId));
      (row.details?.stockChanges ?? []).forEach((change) => variantIds.add(change.variantId));
    }
  }
  if (stockDelta) {
    exchangeIds.flatMap((id) => itemsByMovement.get(id) ?? []).forEach((item) => variantIds.add(item.variantId));
  }
  const names = await variantsRepository.findDisplayNames([...variantIds], businessId);

  const productIds = [...new Set(rows.map((row) => row.details?.productId).filter((id) => id !== undefined))];
  const productNames = await productsRepository.findNamesByIds(productIds, businessId);
  const exchangeTotals = await salesRepository.findTotalsByIds([...new Set(exchangeIds)], businessId);

  return {
    items: rows.map((row) => {
      const items = itemsByMovement.get(row.id) ?? [];
      const sale = row.sale;
      const isReturn = row.type === MOVEMENT_TYPES.RETURN;
      // Una venta anulada no tiene nada pendiente de entregar.
      const delivery = deliverySummary(sale && row.status === 'active' ? items : [], sale?.deliveryStatus);
      const item = {
        id: row.id,
        ref: movementRef(row.type, row.id),
        type: row.type,
        status: row.status,
        reason: row.reason,
        createdAt: row.createdAt,
        user: row.user,
        userName: row.user.name,
        detail: rowDetail(row, items, names, productNames),
        amount: sale ? sale.total : isReturn ? returnAmount(row.details, exchangeTotals) : null,
        units: rowUnits(row, items),
        itemsCount: items.length,
        totalQuantity: items.reduce((sum, i) => sum + i.quantity, 0),
        customerName: sale?.customerName ?? null,
        paymentStatus: sale?.paymentStatus ?? null,
        deliveryStatus: sale?.deliveryStatus ?? null,
        isBackorder: delivery.isBackorder,
        pendingItems: withNames(delivery.pending, names),
        balance: sale ? fromCents(toCents(sale.total) - toCents(sale.paidAmount)) : null,
        // Va aparte de paymentStatus y balance, que son de ventas.
        purchase: row.purchase
          ? { supplierName: row.purchase.supplierName, ...purchaseDebt(row.purchase) }
          : null,
        ...(row.voided ? { voided: row.voided } : {}),
        ...(row.periodAmount !== undefined ? { periodAmount: row.periodAmount } : {}),
        ...(row.type === MOVEMENT_TYPES.PRODUCT_EDIT ? { productActive: productActiveChange(row.details) } : {}),
      };
      if (stockDelta) {
        item.voidReason = row.voided?.reason ?? null;
        item.voidedBy = row.voided?.by?.name ?? null;
        item.voidedAt = row.voided?.at ?? null;
        item.stockDelta = restoreStockDelta(row, items, itemsByMovement, names);
      }
      return item;
    }),
    page: filters.page,
    limit: filters.limit,
    total,
    ...(periodTotal !== undefined ? { periodTotal } : {}),
  };
}

export async function getById(businessId, id) {
  const movement = await hydrateMovement(businessId, id);
  if (!movement) {
    throw AppError.notFound();
  }
  return movement;
}
