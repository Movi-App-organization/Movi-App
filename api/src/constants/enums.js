export const ROLES = Object.freeze({
  ADMIN: 'admin',
  SELLER: 'seller',
});

export const MOVEMENT_TYPES = Object.freeze({
  PRODUCT_CREATE: 'product_create',
  PRODUCT_EDIT: 'product_edit',
  STOCK_IN: 'stock_in',
  STOCK_OUT: 'stock_out',
  SALE: 'sale',
  RETURN: 'return',
});

// Zona horaria del negocio (fija, no DST). La base guarda todo en UTC (ver pool.on('connection')
// en config/db.js); los filtros de fecha de movimientos convierten día local -> rango UTC con esto.
export const BUSINESS_UTC_OFFSET = '-03:00';
