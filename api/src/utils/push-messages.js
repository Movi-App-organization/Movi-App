// Textos de las notificaciones push.

// Con el umbral apagado (0) solo se avisa al llegar a 0.
export function lowStockMessage(businessName, variantName, stock, threshold) {
  if (threshold === 0) return { title: `${businessName}: sin stock`, body: variantName };
  const left = stock === 0 ? 'sin stock' : stock === 1 ? 'queda 1' : `quedan ${stock}`;
  return { title: `${businessName}: stock bajo`, body: `${variantName}: ${left}` };
}

const number = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const money = (value) => `$${number.format(value)}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function dailySalesMessage(businessName, { sales, sold }) {
  return { title: `${businessName}: ventas de hoy`, body: `${plural(sales, 'venta', 'ventas')} por ${money(sold)}` };
}

export function dailyDebtsMessage(businessName, customers, suppliers) {
  const parts = [];
  if (customers.total > 0) parts.push(`Te deben ${money(customers.total)} (${plural(customers.count, 'venta', 'ventas')})`);
  if (suppliers.total > 0) parts.push(`Debés ${money(suppliers.total)} (${plural(suppliers.count, 'compra', 'compras')})`);
  return { title: `${businessName}: deudas`, body: parts.join(' · ') };
}
