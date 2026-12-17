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

      if (resolution === RETURN_RESOLUTION.EXCHANGE) {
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
          { discountFromSubtotal: (subtotalCents) => Math.min(credit, subtotalCents) },
        );
        exchangeSaleId = replacement.id;
        // Lo que no se usó como descuento se le devuelve al cliente.
        refundCents = credit - toCents(replacement.discount);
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
  if (details?.exchangeSaleId) {
    const exchangeRow = await salesRepository.findById(details.exchangeSaleId, businessId, conn);
    if (exchangeRow) {
      exchangeSale = {
        id: exchangeRow.id,
        number: saleNumber(exchangeRow.id),
        total: exchangeRow.total,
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
  };
}

export async function getById(businessId, id) {
  const result = await hydrateReturn(businessId, id);
  if (!result) {
    throw AppError.notFound();
  }
  return result;
}
