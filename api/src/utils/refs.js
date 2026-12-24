import { MOVEMENT_TYPES } from '../constants/enums.js';

// Único lugar donde se arma la referencia visible de un movimiento: prefijo por tipo + id global
// del movimiento con cuatro dígitos. Los saltos de numeración son correctos (el contador es global).
const PREFIX_BY_TYPE = Object.freeze({
  [MOVEMENT_TYPES.SALE]: 'V',
  [MOVEMENT_TYPES.RETURN]: 'D',
  [MOVEMENT_TYPES.STOCK_IN]: 'C',
  [MOVEMENT_TYPES.STOCK_OUT]: 'E',
  [MOVEMENT_TYPES.PRODUCT_CREATE]: 'P',
  [MOVEMENT_TYPES.PRODUCT_EDIT]: 'P',
});

export function movementRef(type, id) {
  const prefix = PREFIX_BY_TYPE[type];
  if (!prefix) throw new Error(`movementRef: tipo de movimiento desconocido "${type}"`);
  return `${prefix}-${String(id).padStart(4, '0')}`;
}
