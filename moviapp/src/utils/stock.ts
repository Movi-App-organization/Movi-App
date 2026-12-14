import type { StockStatus } from '../types/products'

export const LOW_STOCK_THRESHOLD = 3

/** Estado de una variante: 0 → agotado, ≤ 3 → bajo. */
export function getVariantStockStatus(stock: number): StockStatus {
  if (stock <= 0) return 'out'
  if (stock <= LOW_STOCK_THRESHOLD) return 'low'
  return 'ok'
}

/**
 * Estado de un producto: "out" si todas las variantes están en 0; "low" si alguna tiene ≤ 3;
 * si no, "ok". Usar solo cuando la API no mande `stockStatus`.
 */
export function getStockStatus(variants: { stock: number }[]): StockStatus {
  if (variants.length > 0 && variants.every((v) => v.stock === 0)) return 'out'
  if (variants.some((v) => v.stock <= LOW_STOCK_THRESHOLD)) return 'low'
  return 'ok'
}
