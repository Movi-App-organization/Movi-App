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

/** Un producto dado de baja que impide anular o recuperar (`PRODUCT_INACTIVE`). */
export type InactiveProduct = { productId: number | string; name: string }

export function readProductInactive(err: unknown): InactiveProduct[] {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== 'PRODUCT_INACTIVE' || !Array.isArray(err.details)) return []
  return err.details.flatMap((d): InactiveProduct[] => {
    const o = d as Partial<InactiveProduct> | null
    if (!o || (typeof o.productId !== 'number' && typeof o.productId !== 'string') || typeof o.name !== 'string') return []
    return [{ productId: o.productId, name: o.name }]
  })
}

/** Algo que quedaría inactivo con stock (`STOCK_NOT_ZERO`). `variantId` null = el producto entero. */
export type HiddenStock = { name: string; stock: number }
export type StockNotZero = { variantId: number | string | null; stock: number; inactiveVariants?: HiddenStock[] }

export function readStockNotZero(err: unknown): StockNotZero[] {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== 'STOCK_NOT_ZERO' || !Array.isArray(err.details)) return []
  return err.details.flatMap((d): StockNotZero[] => {
    const o = d as Partial<StockNotZero> | null
    if (!o || typeof o.stock !== 'number') return []
    const hidden = Array.isArray(o.inactiveVariants) ? o.inactiveVariants : []
    return [{ variantId: o.variantId ?? null, stock: o.stock, ...(hidden.length > 0 ? { inactiveVariants: hidden } : {}) }]
  })
}

/** Una venta sin entregar que impide la baja (`PENDING_DELIVERY`). */
export type PendingDelivery = { saleId: number | string; ref: string; customerName: string }

export function readPendingDeliveries(err: unknown): PendingDelivery[] {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== 'PENDING_DELIVERY' || !Array.isArray(err.details)) return []
  return err.details.flatMap((d): PendingDelivery[] => {
    const o = d as Partial<PendingDelivery> | null
    if (!o || (typeof o.saleId !== 'number' && typeof o.saleId !== 'string') || typeof o.ref !== 'string') return []
    return [{ saleId: o.saleId, ref: o.ref, customerName: o.customerName ?? '' }]
  })
}

/**
 * Lo dado de baja que impide anular, recuperar o devolver (409 `PRODUCT_INACTIVE` o `VARIANT_INACTIVE`):
 * el mensaje a mostrar y los productos a enlazar. `null` si el error es otro.
 */
export function readInactiveBlock(err: unknown): { message: string; products: InactiveProduct[] } | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null
  const products = readProductInactive(err)
  if (products.length > 0) return { message: err.message, products }
  if (err.code !== 'VARIANT_INACTIVE' || !Array.isArray(err.details)) return null
  const variants = err.details.flatMap((d): InactiveProduct[] => {
    const o = d as Partial<InactiveProduct> | null
    if (!o || (typeof o.productId !== 'number' && typeof o.productId !== 'string') || typeof o.name !== 'string') return []
    return [{ productId: o.productId, name: o.name }]
  })
  if (variants.length === 0) return null
  return {
    message: `${err.message} ${variants.map((v) => v.name).join(', ')}.`,
    products: variants.filter((v, i) => variants.findIndex((o) => o.productId === v.productId) === i),
  }
}
