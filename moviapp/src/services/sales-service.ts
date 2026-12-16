import { ApiNotConnectedError } from '../lib/errors'
import type { CreateSalePayload, SaleResult, SaleVariant } from '../types/sales'

/** Variantes vendibles con stock y precio (en pesos). */
export async function searchSellableVariants(q: string): Promise<SaleVariant[]> {
  // TODO(api): GET /variants?q=  → { variantId, productName, label, code, stock, price }
  void q
  return []
}

export async function createSale(payload: CreateSalePayload): Promise<SaleResult> {
  // TODO(api): POST /sales
  //   409 INSUFFICIENT_STOCK: details = [{ variantId, available }] (misma forma que el egreso).
  //   El servidor recalcula descuentos, total y payment_status; el front solo previsualiza.
  void payload
  throw new ApiNotConnectedError('POST /sales')
}
