import { ApiError } from './api'

/** Una variante que no alcanza, tal como la informa la API en `INSUFFICIENT_STOCK`. */
export type StockShortage = {
  variantId: string | number
  name: string
  available: number
  requested: number
}

/**
 * Único lector de 409 INSUFFICIENT_STOCK para todas las pantallas (venta, egreso, devolución,
 * anular y recuperar). Verifica el `code`: cualquier otro 409 devuelve []. Descarta entradas mal formadas.
 */
export function readInsufficientStock(err: unknown): StockShortage[] {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== 'INSUFFICIENT_STOCK' || !Array.isArray(err.details)) {
    return []
  }
  return err.details.flatMap((d): StockShortage[] => {
    const o = d as Partial<StockShortage> | null
    if (!o || (typeof o.variantId !== 'number' && typeof o.variantId !== 'string')) return []
    if (typeof o.name !== 'string' || typeof o.available !== 'number' || typeof o.requested !== 'number') return []
    return [{ variantId: o.variantId, name: o.name, available: o.available, requested: o.requested }]
  })
}
