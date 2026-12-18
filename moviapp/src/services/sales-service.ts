import { apiFetch } from '../lib/api'
import { ApiNotConnectedError } from '../lib/errors'
import { parseApiMoney } from '../utils/money'
import type { CreateSalePayload, SaleResult, SaleVariant } from '../types/sales'

/** Variantes vendibles con stock y precio (en pesos). */
export async function searchSellableVariants(q: string): Promise<SaleVariant[]> {
  const params = new URLSearchParams({ q, limit: '20' })
  const rows = await apiFetch<
    { variantId: number; productName: string; label: string; code: string; stock: number; price: string }[]
  >(`/variants?${params.toString()}`)
  return rows.map((r) => ({
    variantId: r.variantId,
    productName: r.productName,
    label: r.label,
    code: r.code,
    stock: r.stock,
    price: parseApiMoney(r.price),
  }))
}

export async function createSale(payload: CreateSalePayload): Promise<SaleResult> {
  // TODO(api): POST /sales
  //   409 INSUFFICIENT_STOCK: details = [{ variantId, available }] (misma forma que el egreso).
  //   El servidor recalcula descuentos, total y payment_status; el front solo previsualiza.
  void payload
  throw new ApiNotConnectedError('POST /sales')
}
