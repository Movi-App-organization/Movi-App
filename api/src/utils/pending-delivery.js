import { DELIVERY_STATUS } from '../constants/enums.js';

// Resumen de entrega de una venta con productos por encargo.
// - isBackorder: nada entregado y todo por encargo (la etiqueta "Por encargo"). No se guarda en la base.
// - pending: lo que falta entregar, sumado por variante. Vacío si la venta no tiene encargos.
export function deliverySummary(items, deliveryStatus) {
  const open = deliveryStatus !== DELIVERY_STATUS.DELIVERED && items.some((item) => item.isBackorder);
  if (!open) return { isBackorder: false, pending: [] };

  const pending = new Map();
  for (const { variantId, quantity, isDelivered } of items) {
    if (!isDelivered) pending.set(variantId, (pending.get(variantId) ?? 0) + quantity);
  }
  return {
    isBackorder: deliveryStatus === DELIVERY_STATUS.PENDING && items.every((item) => item.isBackorder),
    pending: [...pending].map(([variantId, quantity]) => ({ variantId, quantity })),
  };
}

// `names`: Map variantId -> nombre para mostrar.
export const withNames = (pending, names) =>
  pending.map(({ variantId, quantity }) => ({ name: names.get(variantId) ?? `Variante ${variantId}`, quantity }));
