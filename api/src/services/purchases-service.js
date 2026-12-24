import { AppError } from '../utils/AppError.js';
import { toCents, fromCents } from '../utils/money.js';
import { movementRef } from '../utils/refs.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { pool, withTransaction } from '../config/db.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as purchasesRepository from '../repositories/purchases-repository.js';
import * as purchasePaymentsRepository from '../repositories/purchase-payments-repository.js';
import { derivePaymentStatus } from './sales-service.js';

export const purchaseNumber = (id) => movementRef(MOVEMENT_TYPES.STOCK_IN, id);

function checkedAmount(amount, balanceCents) {
  const cents = toCents(amount);
  if (cents <= 0 || cents > balanceCents) {
    throw AppError.badRequest('El pago tiene que ser mayor a 0 y no superar lo que falta', 'INVALID_PAYMENT_AMOUNT', {
      balance: fromCents(balanceCents),
    });
  }
  return fromCents(cents);
}

const summary = (totalCents, paidCents) => ({
  paidAmount: fromCents(paidCents),
  balance: fromCents(totalCents - paidCents),
  paymentStatus: derivePaymentStatus(paidCents, totalCents),
});

// Lo pagado sale siempre de los pagos activos. La compra ya tiene que estar bloqueada o ser nueva.
export async function recalculate(businessId, purchaseId, conn) {
  const purchase = await purchasesRepository.findById(purchaseId, businessId, conn);
  const extras = await purchasesRepository.findExtraCostsWithPaid(purchaseId, businessId, conn);
  const paidBy = await purchasePaymentsRepository.sumActiveByConcept(purchaseId, businessId, conn);
  const state = (amount, key) => {
    const paid = toCents(paidBy.get(key) ?? '0.00');
    return { paidAmount: fromCents(paid), paymentStatus: derivePaymentStatus(paid, toCents(amount)) };
  };

  await purchasesRepository.updatePayment(purchaseId, businessId, state(purchase.goodsTotal, null), conn);
  for (const extra of extras) {
    await purchasesRepository.updateExtraCostPayment(extra.id, businessId, state(extra.amount, extra.id), conn);
  }
}

// La compra de un ingreso nuevo, con sus adicionales y pagos iniciales, en la transacción del ingreso.
export async function register(conn, { businessId, userId, movementId, goodsTotal, supplierName, payment, extraCosts }) {
  await purchasesRepository.create({ businessId, movementId, goodsTotal, supplierName }, conn);

  const pay = async (extraCostId, total, data) => {
    if (!data) return;
    const amount = checkedAmount(data.amount, toCents(total));
    await purchasePaymentsRepository.create(
      { businessId, purchaseId: movementId, extraCostId, amount, method: data.method, userId },
      conn,
    );
  };

  await pay(null, goodsTotal, payment);
  for (const extra of extraCosts) {
    const id = await purchasesRepository.createExtraCost(
      { businessId, purchaseId: movementId, concept: extra.concept, amount: extra.amount },
      conn,
    );
    await pay(id, extra.amount, extra.payment);
  }
  await recalculate(businessId, movementId, conn);
}

// Bloque `purchase` del detalle. null si la compra es anterior a los pagos.
export async function hydratePurchase(businessId, purchaseId, conn = pool) {
  const purchase = await purchasesRepository.findById(purchaseId, businessId, conn);
  if (!purchase) return null;

  const extras = await purchasesRepository.findExtraCostsWithPaid(purchaseId, businessId, conn);
  const payments = await purchasePaymentsRepository.findByPurchaseId(purchaseId, businessId, conn);

  const concepts = [
    { extraCostId: null, concept: null, amount: purchase.goodsTotal, paid: purchase.paidAmount },
    ...extras.map((e) => ({ extraCostId: e.id, concept: e.concept, amount: e.amount, paid: e.paidAmount })),
  ];
  const sum = (key) => concepts.reduce((total, concept) => total + toCents(concept[key]), 0);

  return {
    id: purchaseId,
    ref: purchaseNumber(purchaseId),
    supplierName: purchase.supplierName,
    total: fromCents(sum('amount')),
    ...summary(sum('amount'), sum('paid')),
    concepts: concepts.map(({ paid, ...concept }) => ({
      ...concept,
      ...summary(toCents(concept.amount), toCents(paid)),
      payments: payments
        .filter((payment) => payment.extraCostId === concept.extraCostId)
        .map(({ extraCostId, ...payment }) => payment),
    })),
  };
}

// Orden de bloqueo: movimiento -> compra -> pagos. Es el mismo que usan anular y recuperar.
async function lockActivePurchase(businessId, id, conn) {
  const movement = await movementsRepository.findByIdForUpdate(id, businessId, conn);
  if (!movement || movement.type !== MOVEMENT_TYPES.STOCK_IN) throw AppError.notFound();
  if (movement.status === 'voided') throw AppError.conflict('La compra está anulada', 'PURCHASE_VOIDED');

  const purchase = await purchasesRepository.findByIdForUpdate(id, businessId, conn);
  if (!purchase) throw AppError.conflict('Esta compra no tiene datos de pago', 'PURCHASE_WITHOUT_PAYMENTS');
  return purchase;
}

export async function createPayment(businessId, userId, purchaseId, { method, amount, extraCostId = null }) {
  return withTransaction(async (conn) => {
    const purchase = await lockActivePurchase(businessId, purchaseId, conn);

    let concept = { amount: purchase.goodsTotal, paidAmount: purchase.paidAmount };
    if (extraCostId !== null) {
      const extras = await purchasesRepository.findExtraCostsWithPaid(purchaseId, businessId, conn);
      concept = extras.find((extra) => extra.id === extraCostId);
      if (!concept) throw AppError.notFound('El costo adicional no es de esta compra');
    }

    const balance = toCents(concept.amount) - toCents(concept.paidAmount);
    if (balance === 0) throw AppError.conflict('Ya está pagado', 'PURCHASE_ALREADY_PAID');

    await purchasePaymentsRepository.create(
      { businessId, purchaseId, extraCostId, amount: checkedAmount(amount, balance), method, userId },
      conn,
    );
    await recalculate(businessId, purchaseId, conn);
    return hydratePurchase(businessId, purchaseId, conn);
  });
}

export async function voidPayment(businessId, userId, purchaseId, paymentId, { reason }) {
  return withTransaction(async (conn) => {
    await lockActivePurchase(businessId, purchaseId, conn);
    const payment = await purchasePaymentsRepository.findByIdForUpdate(paymentId, purchaseId, businessId, conn);
    if (!payment) throw AppError.notFound();
    if (payment.status === 'voided') throw AppError.conflict('El pago ya está anulado', 'PAYMENT_ALREADY_VOIDED');

    await purchasePaymentsRepository.markVoided(paymentId, businessId, { userId, reason }, conn);
    await recalculate(businessId, purchaseId, conn);
    return hydratePurchase(businessId, purchaseId, conn);
  });
}
