import { AppError } from '../utils/AppError.js';
import { toCents, fromCents } from '../utils/money.js';
import { PAYMENT_STATUS } from '../constants/enums.js';
import { withTransaction } from '../config/db.js';
import * as paymentsRepository from '../repositories/payments-repository.js';
import * as salesRepository from '../repositories/sales-repository.js';
import * as salesService from './sales-service.js';
import { trackSale } from './sale-notifier.js';

// Orden de bloqueo: venta/movimiento -> cobros. La venta ya tiene que estar bloqueada.
export async function recalculate(businessId, sale, conn) {
  const paid = toCents(await paymentsRepository.sumActiveBySale(sale.id, businessId, conn));

  await salesRepository.updatePayment(
    sale.id,
    businessId,
    { paidAmount: fromCents(paid), paymentStatus: salesService.derivePaymentStatus(paid, toCents(sale.total)) },
    conn,
  );
}

export async function create(businessId, userId, saleId, { method, amount }) {
  return withTransaction(async (conn) => {
    const sale = await salesService.lockActiveSale(businessId, saleId, conn);
    if (sale.paymentStatus === PAYMENT_STATUS.PAID) {
      throw AppError.conflict('La venta ya está pagada', 'SALE_ALREADY_PAID');
    }

    const balance = toCents(sale.total) - toCents(sale.paidAmount);
    const cents = toCents(amount);
    if (cents <= 0 || cents > balance) {
      throw AppError.badRequest('El monto tiene que ser mayor a 0 y no superar el saldo', 'INVALID_PAYMENT_AMOUNT', {
        balance: fromCents(balance),
      });
    }

    await paymentsRepository.create({ businessId, saleId, amount: fromCents(cents), method, userId }, conn);
    await recalculate(businessId, sale, conn);

    const updated = await salesService.hydrateSale(businessId, saleId, conn);
    trackSale(conn, businessId, updated);
    return updated;
  });
}

export async function voidPayment(businessId, userId, paymentId, { reason }) {
  // Fuera de la transacción a propósito: una lectura sin lock adentro fijaría la foto de los
  // datos antes de tener la venta bloqueada, y la suma podría ignorar un cobro recién
  // confirmado. sale_id no cambia nunca.
  const found = await paymentsRepository.findById(paymentId, businessId);
  if (!found) {
    throw AppError.notFound();
  }

  return withTransaction(async (conn) => {
    const sale = await salesService.lockActiveSale(businessId, found.saleId, conn);
    const payment = await paymentsRepository.findByIdForUpdate(paymentId, businessId, conn);
    if (payment.status === 'voided') {
      throw AppError.conflict('El cobro ya está anulado', 'PAYMENT_ALREADY_VOIDED');
    }

    await paymentsRepository.markVoided(paymentId, businessId, { userId, reason }, conn);
    await recalculate(businessId, sale, conn);

    return salesService.hydrateSale(businessId, sale.id, conn);
  });
}
