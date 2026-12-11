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
