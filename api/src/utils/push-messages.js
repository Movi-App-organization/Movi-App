// Textos de las notificaciones push.
import { PAYMENT_STATUS } from '../constants/enums.js';

// Con el umbral apagado (0) solo se avisa al llegar a 0.
export function lowStockMessage(businessName, variantName, stock, threshold) {
  if (threshold === 0) return { title: `${businessName}: sin stock`, body: variantName };
  const left = stock === 0 ? 'sin stock' : stock === 1 ? 'queda 1' : `quedan ${stock}`;
  return { title: `${businessName}: stock bajo`, body: `${variantName}: ${left}` };
}

const number = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const money = (value) => `$${number.format(value)}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const saleBody = (total, units, state) => `${money(Number(total))} · ${plural(units, 'producto', 'productos')} · ${state}`;

// Venta nueva sin finalizar: si ya está cobrada, lo que falta es entregarla.
export function newSaleMessage(businessName, { total, units, paymentStatus }) {
  const state =
    paymentStatus === PAYMENT_STATUS.PAID
      ? 'pendiente de entrega'
      : paymentStatus === PAYMENT_STATUS.PARTIAL
        ? 'cobro parcial'
        : 'pendiente de cobro';
  return { title: `${businessName}: nueva venta`, body: saleBody(total, units, state) };
}

export function finishedSaleMessage(businessName, { total, units }) {
  return { title: `${businessName}: venta finalizada`, body: saleBody(total, units, 'finalizada y cobrada') };
}

export function dailySalesMessage(businessName, { sales, sold }) {
  return { title: `${businessName}: ventas de hoy`, body: `${plural(sales, 'venta', 'ventas')} por ${money(sold)}` };
}

export function dailyDebtsMessage(businessName, customers, suppliers) {
  const parts = [];
  if (customers.total > 0) parts.push(`Te deben ${money(customers.total)} (${plural(customers.count, 'venta', 'ventas')})`);
  if (suppliers.total > 0) parts.push(`Debés ${money(suppliers.total)} (${plural(suppliers.count, 'compra', 'compras')})`);
  return { title: `${businessName}: deudas`, body: parts.join(' · ') };
}
