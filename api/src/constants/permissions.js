import { ROLES, MOVEMENT_TYPES } from './enums.js';

// Quién puede crear cada tipo de movimiento. Lo usan las rutas de creación y la anulación:
// un movimiento solo lo anula un rol que podría haberlo creado. Los tipos que no están acá
// todavía no se pueden anular.
export const MOVEMENT_ROLES = Object.freeze({
  [MOVEMENT_TYPES.STOCK_IN]: Object.freeze([ROLES.ADMIN, ROLES.SELLER]),
  [MOVEMENT_TYPES.STOCK_OUT]: Object.freeze([ROLES.ADMIN]),
  [MOVEMENT_TYPES.PRODUCT_EDIT]: Object.freeze([ROLES.ADMIN]),
});
