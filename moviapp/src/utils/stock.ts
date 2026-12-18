import type { StockStatus } from '../types/products'

/** Estado de una variante: sin unidades es "out"; cualquier otra cantidad es "ok". No hay "stock bajo". */
export function getVariantStockStatus(stock: number): StockStatus {
  return stock <= 0 ? 'out' : 'ok'
}
