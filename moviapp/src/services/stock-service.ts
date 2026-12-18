import { apiFetch } from '../lib/api'
import { ApiNotConnectedError } from '../lib/errors'
import type { StockInPayload, StockMovementResult, StockOutPayload, VariantResult } from '../types/stock'

export const VARIANT_SEARCH_LIMIT = 20

type RawVariantHit = { variantId: number; productName: string; label: string; code: string; stock: number }

/** Variantes activas de productos activos, también las que tienen stock 0 (se pueden ingresar). */
export async function searchVariants(q: string): Promise<VariantResult[]> {
  const params = new URLSearchParams({ q, limit: String(VARIANT_SEARCH_LIMIT) })
  const rows = await apiFetch<RawVariantHit[]>(`/variants?${params.toString()}`)
  return rows.map((r) => ({ variantId: r.variantId, productName: r.productName, label: r.label, code: r.code, stock: r.stock }))
}

export async function createStockIn(payload: StockInPayload): Promise<StockMovementResult> {
  // TODO(api): POST /movements/stock-in
  void payload
  throw new ApiNotConnectedError('POST /movements/stock-in')
}

export async function createStockOut(payload: StockOutPayload): Promise<StockMovementResult> {
  // TODO(api): POST /movements/stock-out (409 si no alcanza el stock)
  void payload
  throw new ApiNotConnectedError('POST /movements/stock-out')
}
