import { AppError } from '../utils/AppError.js';
import { toCents, fromCents } from '../utils/money.js';
import { MOVEMENT_TYPES, DELIVERY_STATUS } from '../constants/enums.js';
import { pool } from '../config/db.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as productsRepository from '../repositories/products-repository.js';
import * as categoriesRepository from '../repositories/categories-repository.js';
import * as usersRepository from '../repositories/users-repository.js';
import * as purchasesRepository from '../repositories/purchases-repository.js';
import * as movementsService from './movements-service.js';
import * as salesService from './sales-service.js';
import * as returnsService from './returns-service.js';
import * as purchasesService from './purchases-service.js';
import { describeChanges, variantLabels } from './products-service.js';
import { movementRef } from '../utils/refs.js';
import { productActiveChange } from '../utils/product-active.js';

const refOf = (id) => ({ id, ref: movementRef(MOVEMENT_TYPES.SALE, id) });
const returnRef = (id) => ({ id, ref: movementRef(MOVEMENT_TYPES.RETURN, id) });

// Entregas de una venta. Una sola y completa: la de la venta, sin detalle. Si no, una por cada vez que se
// entregó algo, con data.items = [{ name, values, quantity }].
function deliveryEvents(sale, movementItems) {
  const groups = new Map();
  for (const item of movementItems.filter((i) => i.isDelivered)) {
    const key = `${item.deliveredAt.getTime()}-${item.deliveredBy.id}`;
    const group = groups.get(key) ?? { user: item.deliveredBy, at: item.deliveredAt, items: [] };
    group.items.push({ name: item.productName, values: item.values, quantity: item.quantity });
    groups.set(key, group);
  }

  if (sale.delivery.status === DELIVERY_STATUS.DELIVERED && groups.size <= 1) {
    return [{ kind: 'delivered', user: sale.delivery.by, at: sale.delivery.at, data: {} }];
  }
  return [...groups.values()].map(({ user, at, items }) => ({ kind: 'delivered', user, at, data: { items } }));
}

// Eventos del movimiento para que el front arme los textos: { kind, user, at, data }.
// kind: created | payment | purchase_payment | delivered | voided | restored. Del más viejo al más nuevo.
// Los cobros anulados figuran como `payment` con data.status = 'voided'.
function buildEvents(movement, sale, purchase) {
  const events = [{ kind: 'created', user: movement.user, at: movement.createdAt, data: {} }];

  for (const payment of sale?.payments ?? []) {
    events.push({
      kind: 'payment',
      user: payment.user,
      at: payment.createdAt,
      data: { paymentId: payment.id, method: payment.method, amount: payment.amount, status: payment.status },
    });
  }
  for (const { concept, payments } of purchase?.concepts ?? []) {
    for (const payment of payments) {
      events.push({
        kind: 'purchase_payment',
        user: payment.user,
        at: payment.createdAt,
        data: { paymentId: payment.id, method: payment.method, amount: payment.amount, status: payment.status, concept },
      });
    }
  }
  if (sale) events.push(...deliveryEvents(sale, movement.items));
  for (const entry of movement.audit ?? []) {
    events.push({
      kind: entry.action === 'void' ? 'voided' : 'restored',
      user: entry.by,
      at: new Date(entry.at),
      data: { reason: entry.reason ?? null },
    });
  }

  // sort estable: a igual fecha (la base guarda segundos) se respeta el orden de armado.
  return events.map((event, index) => ({ event, index })).sort((a, b) => a.event.at - b.event.at || a.index - b.index).map(({ event }) => event);
}

const lineName = (item) => item.productName;

// Líneas de ingreso y egreso, con el stock antes y después. En un ingreso suma el costo de la línea,
// y el costo y el precio anteriores. Los ingresos viejos no los tienen guardados: van en null.
function stockLines(movement) {
  const changes = new Map((movement.details?.stockChanges ?? []).map((change) => [change.variantId, change]));
  const updates = new Map((movement.details?.variantsUpdated ?? []).map((entry) => [entry.variantId, entry.changes]));
  return movement.items.map((item) => {
    const update = updates.get(item.variantId);
    const finalCost = update?.cost?.after ?? item.unitPrice;
    return {
      variantId: item.variantId,
      name: lineName(item),
      code: item.code,
      values: item.values,
      quantity: item.quantity,
      unitCost: item.unitPrice,
      subtotalCost: item.unitPrice === null ? null : fromCents(toCents(item.unitPrice) * item.quantity),
      finalCost,
      finalSubtotal: finalCost === null ? null : fromCents(toCents(finalCost) * item.quantity),
      costBefore: update?.cost?.before ?? null,
      priceBefore: update?.price?.before ?? null,
      priceAfter: update?.price?.after ?? null,
      stockBefore: changes.get(item.variantId)?.before ?? null,
      stockAfter: changes.get(item.variantId)?.after ?? null,
    };
  });
}

// Total del ingreso. Si a alguna línea le falta el costo (ingresos viejos), no hay total.
function totalCost(lines) {
  if (lines.some((line) => line.subtotalCost === null)) return null;
  return fromCents(lines.reduce((sum, line) => sum + toCents(line.subtotalCost), 0));
}

async function productBlock(businessId, productId, conn) {
  const names = await productsRepository.findNamesByIds([productId], businessId, conn);
  return { id: productId, name: names.get(productId) ?? null };
}

async function productCreateBlock(businessId, movement, conn) {
  const details = movement.details ?? {};
  const created = details.variants ?? [];
  const product = await productBlock(businessId, details.productId, conn);

  const categories = await categoriesRepository.findAllByBusiness(businessId, conn);
  const category = categories.find((c) => c.id === details.categoryId)?.name ?? null;

  const valueRows = await variantsRepository.findValuesByVariantIds(created.map((v) => v.variantId), businessId, conn);
  const labels = variantLabels(valueRows);
  const initial = new Map(movement.items.map((item) => [item.variantId, item.quantity]));

  // "Talle (S, M) · Color (Negro)": atributos del producto con los valores usados.
  const byAttribute = new Map();
  for (const row of valueRows.sort((a, b) => a.attributeId - b.attributeId || a.attributeValueId - b.attributeValueId)) {
    const entry = byAttribute.get(row.attributeId) ?? { name: row.attributeName, values: [] };
    if (!entry.values.includes(row.value)) entry.values.push(row.value);
    byAttribute.set(row.attributeId, entry);
  }

  return {
    product,
    category,
    attributes: [...byAttribute.values()].map((a) => `${a.name} (${a.values.join(', ')})`).join(' · '),
    variants: created.map((v) => ({
      variantId: v.variantId,
      name: product.name,
      label: labels.get(v.variantId) ?? '',
      code: v.code,
      price: v.price,
      initialStock: initial.get(v.variantId) ?? 0,
    })),
  };
}

async function productEditBlock(businessId, movement, conn) {
  const details = movement.details ?? {};
  const variantIds = [
    ...(details.variantsUpdated ?? []).map((v) => v.variantId),
    ...(details.stockChanges ?? []).map((v) => v.variantId),
    ...(details.variantsAdded ?? []).map((v) => v.variantId),
  ];
  const labels = variantLabels(await variantsRepository.findValuesByVariantIds([...new Set(variantIds)], businessId, conn));
  const categoryNames = new Map((await categoriesRepository.findAllByBusiness(businessId, conn)).map((c) => [c.id, c.name]));

  return {
    product: await productBlock(businessId, details.productId, conn),
    changes: describeChanges(details, labels, categoryNames),
    productActive: productActiveChange(details),
  };
}

async function saleBlock(businessId, movement, conn) {
  const sale = await salesService.hydrateSale(businessId, movement.id, conn);
  const activeReturnIds = await movementsRepository.findActiveReturnIds(businessId, movement.id, conn);
  const originIds = await movementsRepository.findExchangeReturnIds(businessId, movement.id, { activeOnly: true }, conn);

  // Stock actual de cada producto, para saber si un encargo ya se puede entregar.
  const stocks = await variantsRepository.findStocks([...new Set(sale.items.map((i) => i.variantId))], businessId, conn);

  return {
    sale: { ...sale, items: sale.items.map((item) => ({ ...item, stock: stocks.get(item.variantId) ?? 0 })) },
    activeReturns: activeReturnIds.map(returnRef),
    originReturn: originIds[0] ? returnRef(originIds[0]) : null,
  };
}

async function returnBlock(businessId, id, details, conn) {
  const ret = await returnsService.hydrateReturn(businessId, id, conn);
  const original = await salesService.hydrateSale(businessId, ret.sale.id, conn);
  const refund = toCents(ret.refundAmount);
  const charged = ret.exchangeSale ? toCents(ret.exchangeSale.total) : 0;
  const diff = charged - refund;
  // Descuento de la venta original aplicado al reemplazo: lo que se restó antes de descontar el crédito.
  const replacementSubtotal = ret.replacementItems.reduce((sum, item) => sum + toCents(item.total), 0);
  const originalDiscount = Math.max(0, replacementSubtotal - toCents(ret.replacementNet));

  return {
    ...ret,
    originalDiscount: fromCents(originalDiscount),
    resolution: details?.resolution ?? (ret.exchangeSale ? 'exchange' : 'refund'),
    sale: { ...refOf(ret.sale.id), customerName: original?.customerName ?? null },
    // Con signo: positivo si se cobró, negativo si se reintegró.
    difference: diff < 0 ? `-${fromCents(-diff)}` : fromCents(diff),
  };
}

// GET /movements/:id. Aditivo: conserva lo que ya devolvía (details, audit, items, voided) y suma lo
// que cada tipo necesita para la pantalla de detalle. Los textos los arma el front.
export async function getDetail(businessId, id, conn = pool) {
  const movement = await movementsService.hydrateMovement(businessId, id, conn);
  if (!movement) throw AppError.notFound();

  const membership = await usersRepository.findMembership(movement.user.id, businessId, conn);
  const result = {
    ...movement,
    ref: movementRef(movement.type, movement.id),
    user: { ...movement.user, role: membership?.role ?? null },
  };

  let sale = null;
  switch (movement.type) {
    case MOVEMENT_TYPES.SALE: {
      const block = await saleBlock(businessId, movement, conn);
      sale = block.sale;
      Object.assign(result, block);
      break;
    }
    case MOVEMENT_TYPES.RETURN: {
      result.return = await returnBlock(businessId, movement.id, movement.details, conn);
      break;
    }
    case MOVEMENT_TYPES.STOCK_IN:
      result.lines = stockLines(movement);
      result.totalCost = totalCost(result.lines);
      result.extraCosts = await purchasesRepository.findExtraCosts(movement.id, businessId, conn);
      result.extraTotal = fromCents(result.extraCosts.reduce((sum, cost) => sum + toCents(cost.amount), 0));
      result.extraPerUnit = movement.details?.extraPerUnit ?? '0.00';
      result.purchaseTotal =
        result.totalCost === null ? null : fromCents(toCents(result.totalCost) + toCents(result.extraTotal));
      result.purchase = await purchasesService.hydratePurchase(businessId, movement.id, conn);
      break;
    case MOVEMENT_TYPES.STOCK_OUT:
      result.lines = stockLines(movement);
      break;
    case MOVEMENT_TYPES.PRODUCT_CREATE:
      Object.assign(result, await productCreateBlock(businessId, movement, conn));
      break;
    case MOVEMENT_TYPES.PRODUCT_EDIT:
      Object.assign(result, await productEditBlock(businessId, movement, conn));
      break;
    default:
      break;
  }

  result.events = buildEvents(movement, sale, result.purchase);
  return result;
}
