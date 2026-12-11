import { ROLES, MOVEMENT_TYPES } from './enums.js';

// Quién puede crear cada tipo de movimiento.
export const MOVEMENT_ROLES = Object.freeze({
  [MOVEMENT_TYPES.STOCK_IN]: Object.freeze([ROLES.ADMIN, ROLES.SELLER]),
  [MOVEMENT_TYPES.STOCK_OUT]: Object.freeze([ROLES.ADMIN]),
  [MOVEMENT_TYPES.PRODUCT_EDIT]: Object.freeze([ROLES.ADMIN]),
});

// Anular y recuperar es solo de admin, sea cual sea el tipo.
export const VOID_ROLES = Object.freeze([ROLES.ADMIN]);

// La papelera la pueden consultar ambos.
export const TRASH_ROLES = Object.freeze([ROLES.ADMIN, ROLES.SELLER]);

// Vender, consultar ventas y entregarlas. Va aparte de MOVEMENT_ROLES porque las ventas tienen
// sus propios endpoints.
export const SALE_ROLES = Object.freeze([ROLES.ADMIN, ROLES.SELLER]);

export const PAYMENT_ROLES = Object.freeze({
  CREATE: Object.freeze([ROLES.ADMIN, ROLES.SELLER]),
  VOID: Object.freeze([ROLES.ADMIN]),
});

// Devolver y cambiar. Consultar una devolución también.
export const RETURN_ROLES = Object.freeze([ROLES.ADMIN, ROLES.SELLER]);
