import { transactionState } from '../config/db.js';
import { PAYMENT_STATUS, DELIVERY_STATUS } from '../constants/enums.js';
import * as businessesRepository from '../repositories/businesses-repository.js';
import { newSaleMessage, finishedSaleMessage } from '../utils/push-messages.js';
import { pushEnabled, sendToAdmins } from './push-sender.js';

const isFinished = (sale) =>
  sale.paymentStatus === PAYMENT_STATUS.PAID && sale.delivery.status === DELIVERY_STATUS.DELIVERED;

// `sale` es la venta ya hidratada, después del cambio. Se avisa si es nueva o si quedó finalizada:
// entregar y cobrar rechazan una venta que ya lo estaba, así que "quedó finalizada" es el paso.
// El aviso sale solo si la transacción hace commit; fuera de withTransaction no hace nada.
export function trackSale(conn, businessId, sale, { isNew = false } = {}) {
  if (!pushEnabled || (!isNew && !isFinished(sale))) return;
  const sales = transactionState(conn, 'sale', () => new Map(), (map) => notifySales(businessId, map));
  sales?.set(sale.id, sale);
}

async function notifySales(businessId, sales) {
  const business = await businessesRepository.findById(businessId);
  for (const sale of sales.values()) {
    const units = sale.items.reduce((sum, item) => sum + item.quantity, 0);
    const data = { total: sale.total, units, paymentStatus: sale.paymentStatus };
    const message = isFinished(sale) ? finishedSaleMessage(business.name, data) : newSaleMessage(business.name, data);
    await sendToAdmins(businessId, message);
  }
}
