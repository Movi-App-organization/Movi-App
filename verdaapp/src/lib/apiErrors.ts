import { parseApiMoney } from '../utils/money'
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

/** Total y precios actuales que informa la API en 409 TOTAL_CHANGED (montos en pesos enteros). */
export type TotalChange = { total: number; prices: { variantId: string | number; unitPrice: number }[] }

/** Lector de 409 TOTAL_CHANGED. Verifica el `code`; devuelve null si no es ese error o viene mal formado. */
export function readTotalChanged(err: unknown): TotalChange | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== 'TOTAL_CHANGED') return null
  const d = err.details as { total?: unknown; items?: unknown } | null
  if (!d || !Array.isArray(d.items)) return null
  try {
    const total = parseApiMoney(d.total as string | number)
    const prices = d.items.map((i) => {
      const o = i as { variantId?: unknown; unitPrice?: unknown }
      if (typeof o.variantId !== 'number' && typeof o.variantId !== 'string') throw new Error('variantId')
      return { variantId: o.variantId, unitPrice: parseApiMoney(o.unitPrice as string | number) }
    })
    return { total, prices }
  } catch {
    return null
  }
}
