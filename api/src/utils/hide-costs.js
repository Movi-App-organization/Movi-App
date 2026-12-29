import { ROLES, MOVEMENT_TYPES } from '../constants/enums.js';

const COST_KEYS = new Set([
  'cost', 'unitCost', 'subtotalCost', 'totalCost', 'costBefore',
  'purchaseCost', 'finalCost', 'finalSubtotal', 'extraCosts', 'extraTotal', 'extraPerUnit', 'purchaseTotal',
  'purchase', 'voidedPurchasePaymentIds',
  'collected', 'costsPaid', 'purchaseDebt', 'stockValue', 'stockShortage',
]);

function withoutCosts(value) {
  if (Array.isArray(value)) {
    return value.filter((item) => item?.field !== 'cost' && item?.kind !== 'purchase_payment').map(withoutCosts);
  }
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;

  const result = Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !COST_KEYS.has(key))
      .map(([key, child]) => [key, withoutCosts(child)]),
  );
  // En un ingreso, el precio unitario del ítem es el costo de compra.
  if (value.type === MOVEMENT_TYPES.STOCK_IN && result.items) {
    result.items = result.items.map((item) => ({ ...item, unitPrice: null }));
  }
  return result;
}

// Los costos son solo del admin: se sacan de la respuesta antes de enviarla.
export function hideCosts(user, data) {
  return user.role === ROLES.ADMIN ? data : withoutCosts(data);
}
