import { MOVEMENT_TYPES } from '../constants/enums.js';

// Tipos cuyos items sacaron stock; en el resto lo sumaron.
const OUTBOUND_TYPES = new Set([MOVEMENT_TYPES.STOCK_OUT, MOVEMENT_TYPES.SALE]);

// Lo que el movimiento le hizo al stock: Map variantId -> delta con signo.
// Anular aplica el inverso; recuperar lo aplica de nuevo.
export function stockEffect(movement, items) {
  const effect = new Map();
  const add = (variantId, delta) => effect.set(variantId, (effect.get(variantId) ?? 0) + delta);

  // Una venta también guarda details.stockChanges, pero su efecto sale solo de los items:
  // sumar ambos lo contaría dos veces.
  // Los items de una devolución con restock = 0 (dañados) nunca volvieron al stock.
  const sign = OUTBOUND_TYPES.has(movement.type) ? -1 : 1;
  for (const item of items) {
    if (item.restock === false) continue;
    // Un encargo sin entregar nunca descontó stock.
    if (item.isBackorder && !item.isDelivered) continue;
    add(item.variantId, sign * item.quantity);
  }

  // En una edición, los ajustes de variantes existentes viven en details (con signo) y el
  // stock inicial de las variantes agregadas, en los items.
  if (movement.type === MOVEMENT_TYPES.PRODUCT_EDIT) {
    for (const change of movement.details?.stockChanges ?? []) {
      add(change.variantId, change.delta);
    }
  }

  return effect;
}
