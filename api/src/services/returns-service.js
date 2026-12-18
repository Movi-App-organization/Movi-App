import { AppError } from '../utils/AppError.js';
import { toCents, fromCents } from '../utils/money.js';
import { MOVEMENT_TYPES, PAYMENT_STATUS, DELIVERY_STATUS, RETURN_RESOLUTION } from '../constants/enums.js';
import { withTransaction, pool } from '../config/db.js';
import * as salesRepository from '../repositories/sales-repository.js';
import * as paymentsRepository from '../repositories/payments-repository.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as returnsRepository from '../repositories/returns-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as movementsService from './movements-service.js';
import * as salesService from './sales-service.js';
import * as stockService from './stock-service.js';

const { saleNumber, returnNumber } = salesService;

// Lo que el cliente pagó efectivamente por una unidad, en centavos y redondeado hacia abajo AL PESO:
// lineTotal / quantity, prorrateado por el descuento global (× total / subtotal).
// Todo en BigInt, incluido el redondeo al peso: lineTotal × total puede superar 2^53, y recién el
// resultado final (siempre múltiplo de 100) se pasa a Number. Con subtotal 0 no hay nada que acreditar.
export function creditPerUnit({ lineTotalCents, quantity, subtotalCents, totalCents }) {
  if (subtotalCents === 0) return 0;
  const wholePesos =
    (BigInt(lineTotalCents) * BigInt(totalCents)) / (BigInt(subtotalCents) * BigInt(quantity) * 100n);
  return Number(wholePesos * 100n);
}

// Reemplazo con el descuento general de la venta original: piso AL PESO de
// replacementSubtotal × total / subtotal (BigInt, igual que el crédito). Con subtotal 0 no hay proporción.
export function replacementNetCents({ replacementSubtotalCents, subtotalCents, totalCents }) {
  if (subtotalCents === 0) return replacementSubtotalCents;
  const wholePesos = (BigInt(replacementSubtotalCents) * BigInt(totalCents)) / (BigInt(subtotalCents) * 100n);
  return Number(wholePesos * 100n);
}

// Suma de las líneas de la venta con su descuento por ítem (la base del descuento general).
export function itemsSubtotalCents(saleItems) {
  return saleItems.reduce((sum, item) => sum + toCents(item.unitPrice) * item.quantity - toCents(item.discount), 0);
}

function assertSettled(sale) {
  if (sale.paymentStatus !== PAYMENT_STATUS.PAID || sale.deliveryStatus !== DELIVERY_STATUS.DELIVERED) {
    throw AppError.conflict('Completá el cobro y la entrega, o anulá la venta', 'SALE_NOT_SETTLED', {
      paymentStatus: sale.paymentStatus,
      deliveryStatus: sale.deliveryStatus,
    });
  }
}

// Por variante: cuánto se vendió, cuánto se acredita por unidad y cuánto ya se devolvió.
export function buildSoldLines(saleItems, totalCents) {
  const lineTotals = saleItems.map((item) => toCents(item.unitPrice) * item.quantity - toCents(item.discount));
  const subtotalCents = lineTotals.reduce((sum, cents) => sum + cents, 0);

  return new Map(
    saleItems.map((item, index) => [
      item.variantId,
      {
        sold: item.quantity,
        unitCreditCents: creditPerUnit({
          lineTotalCents: lineTotals[index],
          quantity: item.quantity,
          subtotalCents,
          totalCents,
        }),
      },
    ]),
  );
}

export function validateReturnItems(items, soldLines, returnedByVariant) {
  const notInSale = [...new Set(items.map((item) => item.variantId))].filter((id) => !soldLines.has(id));
  if (notInSale.length > 0) {
    throw AppError.badRequest('Algunas variantes no estaban en la venta', 'RETURN_ITEM_NOT_IN_SALE', {
      variantIds: notInSale,
    });
  }

  // Dañadas y sanas de la misma variante se suman antes de comparar.
  const requested = new Map();
  for (const item of items) {
    requested.set(item.variantId, (requested.get(item.variantId) ?? 0) + item.quantity);
  }

  const exceeded = [];
  for (const [variantId, quantity] of requested) {
    const { sold } = soldLines.get(variantId);
    const returned = returnedByVariant.get(variantId) ?? 0;
    if (quantity > sold - returned) {
      exceeded.push({ variantId, sold, returned, requested: quantity });
    }
  }
  if (exceeded.length > 0) {
    throw AppError.badRequest('Se quiere devolver más de lo vendido', 'RETURN_EXCEEDS_SOLD', exceeded);
  }
}

function requireRefundMethod(refundMethod) {
  if (!refundMethod) {
    throw AppError.badRequest('Indicá con qué método se reintegra', 'REFUND_METHOD_REQUIRED');
  }
  return refundMethod;
}

export async function createReturn(businessId, userId, saleId, body) {
  const { reason, items, resolution, exchange } = body;

  return withTransaction(
    async (conn) => {
      // Orden de bloqueo: venta -> cobros -> variantes.
      const lockedSale = await salesService.lockActiveSale(businessId, saleId, conn);
      assertSettled(lockedSale);
      await paymentsRepository.findActiveIdsBySaleForUpdate(saleId, businessId, conn);

      const sale = await salesRepository.findById(saleId, businessId, conn);
      const saleItems = await movementsRepository.findItemsByMovementId(saleId, businessId, conn);
      const returnedByVariant = await returnsRepository.returnedQuantitiesBySale(saleId, businessId, conn);

      const soldLines = buildSoldLines(saleItems, toCents(sale.total));
      validateReturnItems(items, soldLines, returnedByVariant);

      const creditLines = items.map((item) => ({
        ...item,
        unitCreditCents: soldLines.get(item.variantId).unitCreditCents,
      }));
      const credit = creditLines.reduce((sum, line) => sum + line.unitCreditCents * line.quantity, 0);

      // Valida antes de escribir lo que ya se puede saber; en un reintegro, el monto es todo el crédito.
      if (resolution === RETURN_RESOLUTION.REFUND && credit > 0) {
        requireRefundMethod(body.refundMethod);
      }

      // Productos y después TODAS las variantes (devueltas, sanas o dañadas, y de reemplazo), por id:
      // el mismo orden que editar un producto, y evita deadlocks entre cambios cruzados.
      const restockItems = items.filter((item) => !item.damaged);
      const lockIds = new Set([...items, ...(exchange?.items ?? [])].map((item) => item.variantId));
      await variantsRepository.findForSaleForUpdate([...lockIds], businessId, conn);

      const returnId = await movementsRepository.create(
        { businessId, userId, type: MOVEMENT_TYPES.RETURN, reason, details: null, movementRefId: saleId },
        conn,
      );
      await movementsRepository.createItems(
        businessId,
        returnId,
        creditLines.map((line) => ({
          variantId: line.variantId,
          quantity: line.quantity,
          unitPrice: fromCents(line.unitCreditCents),
          discount: '0.00',
          restock: !line.damaged,
        })),
        conn,
      );

      const restockByVariant = new Map();
      for (const item of restockItems) {
        restockByVariant.set(item.variantId, (restockByVariant.get(item.variantId) ?? 0) + item.quantity);
      }
      const stockChanges = await stockService.increase(
        conn,
        businessId,
        [...restockByVariant].map(([variantId, quantity]) => ({ variantId, quantity })),
      );

      let refundCents = credit;
      let exchangeSaleId = null;
      let exchangeAmounts = null;

      if (resolution === RETURN_RESOLUTION.EXCHANGE) {
        const applyOriginalDiscount = exchange.applyOriginalDiscount === true;
        const originalSubtotal = itemsSubtotalCents(saleItems);
        // neto = reemplazo (con el descuento de la venta original, si se pidió).
        // a cobrar = max(0, neto − crédito); a reintegrar = max(0, crédito − neto).
        // La venta de reemplazo queda con total = a cobrar: su descuento es todo lo que no se cobra.
        const replacement = await salesService.createSaleWithConn(
          conn,
          businessId,
          userId,
          {
            items: exchange.items,
            payments: exchange.payments,
            delivered: true,
            customerName: sale.customerName,
            customerPhone: sale.customerPhone,
            notes: `Cambio — devolución ${returnNumber(returnId)} de la venta ${saleNumber(saleId)}`,
          },
          {
            discountFromSubtotal: (subtotalCents) => {
              const net = applyOriginalDiscount
                ? replacementNetCents({
                    replacementSubtotalCents: subtotalCents,
                    subtotalCents: originalSubtotal,
                    totalCents: toCents(sale.total),
                  })
                : subtotalCents;
              const charged = Math.max(0, net - credit);
              exchangeAmounts = { net, charged, refunded: Math.max(0, credit - net), applyOriginalDiscount };
              return subtotalCents - charged;
            },
          },
        );
        exchangeSaleId = replacement.id;
        refundCents = exchangeAmounts.refunded;
      }

      let refundMethod = null;
      if (refundCents > 0) {
        refundMethod = requireRefundMethod(body.refundMethod);
      }

      await movementsRepository.updateDetails(
        returnId,
        businessId,
        {
          stockChanges: stockChanges.map((change) => ({ ...change, delta: change.after - change.before })),
          resolution,
          credit: fromCents(credit),
          refundAmount: fromCents(refundCents),
          refundMethod,
          exchangeSaleId,
          ...(exchangeAmounts && {
            applyOriginalDiscount: exchangeAmounts.applyOriginalDiscount,
            replacementNet: fromCents(exchangeAmounts.net),
            charged: fromCents(exchangeAmounts.charged),
          }),
        },
        conn,
      );

      return hydrateReturn(businessId, returnId, conn);
    },
    { readCommitted: true },
  );
}

export async function hydrateReturn(businessId, id, conn = pool) {
  const movement = await movementsService.hydrateMovement(businessId, id, conn);
  if (!movement || movement.type !== MOVEMENT_TYPES.RETURN) return null;

  const saleId = await returnsRepository.findSaleId(id, businessId, conn);
  const { details } = movement;

  let exchangeSale = null;
  let replacementItems = [];
  let replacementSubtotal = 0;
  if (details?.exchangeSaleId) {
    const exchangeRow = await salesRepository.findById(details.exchangeSaleId, businessId, conn);
    if (exchangeRow) {
      const replacement = await movementsService.hydrateMovement(businessId, details.exchangeSaleId, conn);
      replacementItems = replacement.items.map((item) => ({
        variantId: item.variantId,
        code: item.code,
        productName: item.productName,
        values: item.values,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: fromCents(toCents(item.unitPrice) * item.quantity),
      }));
      replacementSubtotal = replacement.items.reduce((sum, item) => sum + toCents(item.unitPrice) * item.quantity, 0);
      exchangeSale = {
        id: exchangeRow.id,
        number: saleNumber(exchangeRow.id),
        total: exchangeRow.total,
        paidAmount: exchangeRow.paidAmount,
      };
    }
  }

  return {
    id: movement.id,
    number: returnNumber(movement.id),
    createdAt: movement.createdAt,
    user: movement.user,
    reason: movement.reason,
    status: movement.status,
    sale: { id: saleId, number: saleNumber(saleId) },
    items: movement.items.map((item) => ({
      variantId: item.variantId,
      code: item.code,
      productName: item.productName,
      values: item.values,
      quantity: item.quantity,
      unitCredit: item.unitPrice,
      damaged: !item.restock,
    })),
    credit: details?.credit ?? '0.00',
    refundAmount: details?.refundAmount ?? '0.00',
    refundMethod: details?.refundMethod ?? null,
    exchangeSale,
    replacementItems,
    // Montos finales del cambio. Las devoluciones anteriores a estos campos: reemplazo sin descuento original.
    replacementNet: details?.replacementNet ?? (exchangeSale ? fromCents(replacementSubtotal) : '0.00'),
    charged: details?.charged ?? (exchangeSale ? exchangeSale.total : '0.00'),
    refunded: details?.refundAmount ?? '0.00',
    applyOriginalDiscount: details?.applyOriginalDiscount ?? false,
  };
}

export async function getById(businessId, id) {
  const result = await hydrateReturn(businessId, id);
  if (!result) {
    throw AppError.notFound();
  }
  return result;
}
