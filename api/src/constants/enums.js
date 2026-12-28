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

export const RETURN_RESOLUTION = Object.freeze({
  REFUND: 'refund',
  EXCHANGE: 'exchange',
});

export const PAYMENT_METHODS = Object.freeze({
  CASH: 'cash',
  DEBIT: 'debit',
  CREDIT: 'credit',
  TRANSFER: 'transfer',
});

export const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  PARTIAL: 'partial',
  PAID: 'paid',
});

export const DELIVERY_STATUS = Object.freeze({
  PENDING: 'pending',
  PARTIAL: 'partial',
  DELIVERED: 'delivered',
});

// Zona horaria del negocio (fija, no DST). La base guarda todo en UTC (ver pool.on('connection')
// en config/db.js); los filtros de fecha de movimientos convierten día local -> rango UTC con esto.
export const BUSINESS_UTC_OFFSET = '-03:00';
