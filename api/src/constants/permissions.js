import { ROLES, MOVEMENT_TYPES } from './enums.js';

// Quién puede crear cada tipo de movimiento.
export const MOVEMENT_ROLES = Object.freeze({
  [MOVEMENT_TYPES.STOCK_IN]: Object.freeze([ROLES.ADMIN]),
  [MOVEMENT_TYPES.STOCK_OUT]: Object.freeze([ROLES.ADMIN]),
  [MOVEMENT_TYPES.PRODUCT_EDIT]: Object.freeze([ROLES.ADMIN]),
});

// Dar de alta productos y categorías: solo admin.
export const CATALOG_CREATE_ROLES = Object.freeze([ROLES.ADMIN]);

// Ver y cambiar la configuración del negocio: solo admin (incluye el porcentaje de ganancia).
export const SETTINGS_ROLES = Object.freeze([ROLES.ADMIN]);

// Anular y recuperar es solo de admin, sea cual sea el tipo.
export const VOID_ROLES = Object.freeze([ROLES.ADMIN]);

// La papelera es solo de admin (decisión 9).
export const TRASH_ROLES = Object.freeze([ROLES.ADMIN]);

// Vender, consultar ventas y entregarlas. Va aparte de MOVEMENT_ROLES porque las ventas tienen
// sus propios endpoints.
export const SALE_ROLES = Object.freeze([ROLES.ADMIN, ROLES.SELLER]);

export const PAYMENT_ROLES = Object.freeze({
  CREATE: Object.freeze([ROLES.ADMIN, ROLES.SELLER]),
  VOID: Object.freeze([ROLES.ADMIN]),
});

// Pagos de una compra: registrar y anular, solo admin.
export const PURCHASE_ROLES = Object.freeze([ROLES.ADMIN]);

// Devolver y cambiar. Consultar una devolución también.
export const RETURN_ROLES = Object.freeze([ROLES.ADMIN, ROLES.SELLER]);

// Listar los usuarios del negocio (para el filtro del historial).
export const USER_ROLES = Object.freeze([ROLES.ADMIN]);

// Inicio: lo ven los dos roles.
export const DASHBOARD_ROLES = Object.freeze([ROLES.ADMIN, ROLES.SELLER]);

// Exportar a CSV (incluye costos): solo admin.
export const EXPORT_ROLES = Object.freeze([ROLES.ADMIN]);

// Importar productos crea catálogo y stock: solo el admin.
export const IMPORT_ROLES = Object.freeze([ROLES.ADMIN]);

// Notificaciones push: solo admin.
export const PUSH_ROLES = Object.freeze([ROLES.ADMIN]);
