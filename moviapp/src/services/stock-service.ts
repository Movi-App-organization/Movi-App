import { ApiNotConnectedError } from '../lib/errors'
import type { StockInPayload, StockMovementResult, StockOutPayload, VariantResult } from '../types/stock'

export async function searchVariants(q: string): Promise<VariantResult[]> {
  // TODO(api): GET /variants?q=
  void q
  return []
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
