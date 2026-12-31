import { AppError } from '../utils/AppError.js';
import { toCents, fromCents, MAX_CENTS } from '../utils/money.js';
import { movementRef } from '../utils/refs.js';
import { MOVEMENT_TYPES, PAYMENT_STATUS, DELIVERY_STATUS } from '../constants/enums.js';
import { withTransaction, pool } from '../config/db.js';
import * as salesRepository from '../repositories/sales-repository.js';
import * as paymentsRepository from '../repositories/payments-repository.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as returnsRepository from '../repositories/returns-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as movementsService from './movements-service.js';
import * as stockService from './stock-service.js';
import { trackSale } from './sale-notifier.js';

export const saleNumber = (id) => movementRef(MOVEMENT_TYPES.SALE, id);
export const returnNumber = (id) => movementRef(MOVEMENT_TYPES.RETURN, id);

const balanceOf = (sale) => fromCents(toCents(sale.total) - toCents(sale.paidAmount));

export function derivePaymentStatus(paidCents, totalCents) {
  // Va primero para que una venta de total 0 quede pagada.
  if (paidCents === totalCents) return PAYMENT_STATUS.PAID;
  return paidCents === 0 ? PAYMENT_STATUS.PENDING : PAYMENT_STATUS.PARTIAL;
}

// Todo entregado = delivered; nada = pending; una parte = partial.
export function deriveDeliveryStatus(items) {
  const delivered = items.filter((item) => item.isDelivered).length;
  if (delivered === items.length) return DELIVERY_STATUS.DELIVERED;
  return delivered === 0 ? DELIVERY_STATUS.PENDING : DELIVERY_STATUS.PARTIAL;
}

function assertSellable(variantIds, variantsById) {
  const missing = variantIds.filter((id) => !variantsById.has(id));
  if (missing.length > 0) {
    throw new AppError('Algunas variantes no pertenecen al negocio', 422, 'INVALID_REFERENCE', {
      variantIds: missing,
    });
  }

  const inactive = variantIds.filter((id) => {
    const variant = variantsById.get(id);
    return !variant.active || !variant.productActive;
  });
  if (inactive.length > 0) {
    throw new AppError('No se pueden vender variantes inactivas', 422, 'VARIANT_INACTIVE', { variantIds: inactive });
  }
}

function assertFits(cents) {
  if (cents > MAX_CENTS) {
    throw AppError.badRequest('El importe de la venta es demasiado grande', 'AMOUNT_TOO_LARGE');
  }
}

// Todo en centavos enteros. subtotal = suma de las líneas ya con su descuento.
// `priceOverrides` (solo lo pasa createReturn): Map variantId → tramos [{ cents, quantity }], en orden.
// Las unidades de esa variante cubiertas por los tramos van a su precio; el resto, al precio de hoy,
// en otra línea. Cada línea guarda un solo unitPrice.
function splitByOverride(item, variantsById, remaining) {
  const { price } = variantsById.get(item.variantId);
  const tramos = remaining.get(item.variantId) ?? [];
  const parts = [];
  let left = item.quantity;
  while (left > 0 && tramos.length > 0) {
    const tramo = tramos[0];
    const used = Math.min(left, tramo.quantity);
    parts.push({ ...item, quantity: used, unitPrice: fromCents(tramo.cents) });
    left -= used;
    tramo.quantity -= used;
    if (tramo.quantity === 0) tramos.shift();
  }
  if (left > 0) parts.push({ ...item, quantity: left, unitPrice: price });
  return parts;
}

function calculateTotals(items, variantsById, globalDiscount = '0', discountFromSubtotal, priceOverrides) {
  let subtotal = 0;
  const remaining = new Map([...(priceOverrides ?? [])].map(([id, tramos]) => [id, tramos.map((t) => ({ ...t }))]));

  const lines = items.flatMap((item) => splitByOverride(item, variantsById, remaining)).map((item) => {
    const price = item.unitPrice;
    const gross = toCents(price) * item.quantity;
    assertFits(gross);

    const discount = toCents(item.discount ?? '0');
    if (discount > gross) {
      throw AppError.badRequest('El descuento supera el subtotal de la línea', 'INVALID_DISCOUNT', {
        variantId: item.variantId,
        lineSubtotal: fromCents(gross),
      });
    }

    subtotal += gross - discount;
    assertFits(subtotal);
    return {
      variantId: item.variantId,
      quantity: item.quantity,
      unitPrice: price,
      discount: fromCents(discount),
      isBackorder: item.isBackorder ?? false,
    };
  });

  const discount = discountFromSubtotal ? discountFromSubtotal(subtotal) : toCents(globalDiscount);
  if (discount > subtotal) {
    throw AppError.badRequest('El descuento supera el subtotal de la venta', 'INVALID_DISCOUNT', {
      subtotal: fromCents(subtotal),
    });
  }

  return { lines, discount, total: subtotal - discount };
}

export async function hydrateSale(businessId, id, conn = pool) {
  const sale = await salesRepository.findById(id, businessId, conn);
  if (!sale) return null;

  const movement = await movementsService.hydrateMovement(businessId, id, conn);
  const payments = await paymentsRepository.findBySaleId(id, businessId, conn);

  const returnedByVariant = await returnsRepository.returnedQuantitiesBySale(id, businessId, conn);
  const returns = (await returnsRepository.findBySale(id, businessId, conn)).map((row) => ({
    id: row.id,
    number: returnNumber(row.id),
    createdAt: row.createdAt,
    credit: row.details?.credit ?? '0.00',
    refundAmount: row.details?.refundAmount ?? '0.00',
    exchangeSaleId: row.details?.exchangeSaleId ?? null,
    status: row.status,
  }));

  let subtotal = 0;
  // Una variante puede tener dos líneas (reemplazo partido): lo devuelto se reparte en orden, sin repetirse.
  const pendingReturned = new Map(returnedByVariant);
  const items = movement.items.map((item) => {
    const returnedHere = Math.min(item.quantity, pendingReturned.get(item.variantId) ?? 0);
    pendingReturned.set(item.variantId, (pendingReturned.get(item.variantId) ?? 0) - returnedHere);
    const lineTotal = toCents(item.unitPrice) * item.quantity - toCents(item.discount);
    subtotal += lineTotal;
    return {
      variantId: item.variantId,
      code: item.code,
      productName: item.productName,
      values: item.values,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discount: item.discount,
      lineTotal: fromCents(lineTotal),
      returnedQuantity: returnedHere,
      id: item.id,
      isBackorder: item.isBackorder,
      isDelivered: item.isDelivered,
      deliveredAt: item.deliveredAt,
    };
  });

  return {
    id: sale.id,
    number: saleNumber(sale.id),
    createdAt: sale.createdAt,
    user: sale.user,
    status: sale.status,
    customerName: sale.customerName,
    customerPhone: sale.customerPhone,
    notes: sale.notes,
    items,
    subtotal: fromCents(subtotal),
    discount: sale.discount,
    total: sale.total,
    paidAmount: sale.paidAmount,
    balance: balanceOf(sale),
    paymentStatus: sale.paymentStatus,
    payments,
    delivery: sale.delivery,
    returns,
  };
}

export async function create(businessId, userId, body) {
  return withTransaction(async (conn) => {
    const sale = await createSaleWithConn(conn, businessId, userId, body);
    trackSale(conn, businessId, sale, { isNew: true });
    return sale;
  });
}

// Crea la venta dentro de una transacción ya abierta (`conn`). `discountFromSubtotal(subtotalCents)`
// reemplaza a body.discount cuando el descuento depende del subtotal calculado (cambios).
export async function createSaleWithConn(conn, businessId, userId, body, { discountFromSubtotal, priceOverrides } = {}) {
  const { items, payments, delivered, customerName, customerPhone, notes } = body;

  // Bloquea las variantes antes de insertar nada: el precio y el stock no cambian hasta el commit.
  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const variants = await variantsRepository.findForSaleForUpdate(variantIds, businessId, conn);
  const variantsById = new Map(variants.map((variant) => [variant.id, variant]));
  assertSellable(variantIds, variantsById);
  // Lo encargado por otros clientes. Va antes de insertar, para no contar los encargos de esta venta.
  const reserved = await variantsRepository.findReservedUnits(variantIds, businessId, conn);

  const { lines, discount, total } = calculateTotals(items, variantsById, body.discount, discountFromSubtotal, priceOverrides);

  // Va antes de los cobros y de cualquier INSERT: si el precio cambió, no se guarda nada.
  if (body.expectedTotal !== undefined && toCents(body.expectedTotal) !== total) {
    throw AppError.conflict('El total de la venta cambió', 'TOTAL_CHANGED', {
      total: fromCents(total),
      items: lines.map(({ variantId, unitPrice }) => ({ variantId, unitPrice })),
    });
  }

  const paid = payments.reduce((sum, payment) => sum + toCents(payment.amount), 0);
  if (paid > total) {
    throw AppError.badRequest('Los cobros superan el total de la venta', 'PAYMENTS_EXCEED_TOTAL', {
      total: fromCents(total),
    });
  }

  const saleId = await movementsRepository.create(
    { businessId, userId, type: MOVEMENT_TYPES.SALE, reason: null, details: null },
    conn,
  );
  // Lo que se lleva ahora: las filas normales, si la venta se entrega. Un encargo nace siempre pendiente.
  const saleLines = lines.map((line) => ({ ...line, isDelivered: delivered && !line.isBackorder }));
  const deliveryStatus = deriveDeliveryStatus(saleLines);
  await movementsRepository.createItems(
    businessId,
    saleId,
    saleLines.map((line) => ({ ...line, deliveredBy: line.isDelivered ? userId : null })),
    conn,
  );

  const stockChanges = await stockService.decrease(
    conn,
    businessId,
    lines.filter((line) => !line.isBackorder).map(({ variantId, quantity }) => ({ variantId, quantity })),
    { reserved },
  );
  await movementsRepository.updateDetails(
    saleId,
    businessId,
    { stockChanges: stockChanges.map((change) => ({ ...change, delta: change.after - change.before })) },
    conn,
  );

  await salesRepository.create(
    {
      id: saleId,
      businessId,
      total: fromCents(total),
      discount: fromCents(discount),
      paidAmount: fromCents(paid),
      paymentStatus: derivePaymentStatus(paid, total),
      deliveryStatus,
      deliveredBy: deliveryStatus === DELIVERY_STATUS.DELIVERED ? userId : null,
      customerName,
      customerPhone,
      notes: notes || null,
    },
    conn,
  );

  for (const payment of payments) {
    await paymentsRepository.create(
      { businessId, saleId, amount: fromCents(toCents(payment.amount)), method: payment.method, userId },
      conn,
    );
  }

  return hydrateSale(businessId, saleId, conn);
}

export async function search(businessId, { from, to, ...filters }) {
  const { fromUtc, toUtc } = movementsService.resolveDateRange(from, to);
  const { total, rows } = await salesRepository.search(businessId, { ...filters, fromUtc, toUtc });
  const aggregates = await movementsRepository.getItemsAggregates(businessId, rows.map((row) => row.id));

  return {
    items: rows.map((row) => ({
      id: row.id,
      number: saleNumber(row.id),
      createdAt: row.createdAt,
      user: row.user,
      customerName: row.customerName,
      // itemsCount = líneas (variantes distintas); units = unidades totales.
      itemsCount: aggregates.get(row.id)?.itemsCount ?? 0,
      units: Number(aggregates.get(row.id)?.totalQuantity ?? 0),
      total: row.total,
      paidAmount: row.paidAmount,
      balance: balanceOf(row),
      paymentStatus: row.paymentStatus,
      deliveryStatus: row.deliveryStatus,
      isBackorder:
        row.deliveryStatus === DELIVERY_STATUS.PENDING && (aggregates.get(row.id)?.allBackorder ?? false),
      status: row.status,
    })),
    page: filters.page,
    limit: filters.limit,
    total,
  };
}

export async function getById(businessId, id) {
  const sale = await hydrateSale(businessId, id);
  if (!sale) {
    throw AppError.notFound();
  }
  return sale;
}

// Bloquea la venta y corta si no existe o está anulada.
export async function lockActiveSale(businessId, id, conn) {
  const sale = await salesRepository.findByIdForUpdate(id, businessId, conn);
  if (!sale) {
    throw AppError.notFound();
  }
  if (sale.status === 'voided') {
    throw AppError.conflict('La venta está anulada', 'SALE_VOIDED');
  }
  return sale;
}

// Entrega filas completas. Un encargo descuenta stock recién acá; una fila normal ya lo descontó al vender.
// Orden de bloqueo: venta -> productos -> variantes, igual que anular y devolver.
export async function deliver(businessId, userId, id, { itemIds } = {}) {
  return withTransaction(async (conn) => {
    const sale = await lockActiveSale(businessId, id, conn);
    if (sale.deliveryStatus === DELIVERY_STATUS.DELIVERED) {
      throw AppError.conflict('La venta ya fue entregada', 'ALREADY_DELIVERED');
    }

    const items = await movementsRepository.findItemsByMovementId(id, businessId, conn);
    const chosen = new Set(itemIds ?? items.filter((item) => !item.isDelivered).map((item) => item.id));
    const selected = items.filter((item) => chosen.has(item.id));
    if (selected.length !== chosen.size) {
      throw AppError.badRequest('Algunos productos no son de esta venta', 'ITEM_NOT_IN_SALE');
    }
    if (selected.some((item) => item.isDelivered)) {
      throw AppError.conflict('Alguno de esos productos ya fue entregado', 'ALREADY_DELIVERED');
    }

    const backorders = selected.filter((item) => item.isBackorder);
    if (backorders.length > 0) {
      const variantIds = [...new Set(backorders.map((item) => item.variantId))];
      await variantsRepository.findForSaleForUpdate(variantIds, businessId, conn);
      await stockService.decrease(
        conn,
        businessId,
        backorders.map(({ variantId, quantity }) => ({ variantId, quantity })),
      );
    }

    await movementsRepository.markItemsDelivered([...chosen], id, businessId, userId, conn);
    const status = deriveDeliveryStatus(
      items.map((item) => ({ isDelivered: item.isDelivered || chosen.has(item.id) })),
    );
    await salesRepository.updateDelivery(id, businessId, { status, userId }, conn);
    const updated = await hydrateSale(businessId, id, conn);
    trackSale(conn, businessId, updated);
    return updated;
  });
}
