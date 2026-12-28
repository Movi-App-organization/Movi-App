import { apiFetch } from '../lib/api'
import { parseApiMoney } from '../utils/money'
import { buildSaleBody, mapSaleReceipt } from './sales-mappers'
import type { CreateSalePayload, SaleReceipt, SaleVariant } from '../types/sales'

/** Variantes vendibles con stock y precio (en pesos). `stock` es lo disponible para vender. */
export async function searchSellableVariants(q: string): Promise<SaleVariant[]> {
  const params = new URLSearchParams({ q, limit: '20' })
  const rows = await apiFetch<
    { variantId: number; productName: string; label: string; code: string; available: number; reserved: number; price: string }[]
  >(`/variants?${params.toString()}`)
  return rows.map((r) => ({
    variantId: r.variantId,
    productName: r.productName,
    label: r.label,
    code: r.code,
    stock: r.available,
    reserved: r.reserved,
    price: parseApiMoney(r.price),
  }))
}

/** 201: venta registrada. 409 INSUFFICIENT_STOCK (details con el disponible) o TOTAL_CHANGED (precio nuevo). */
export async function createSale(payload: CreateSalePayload): Promise<SaleReceipt> {
  const raw = await apiFetch<Parameters<typeof mapSaleReceipt>[0]>('/sales', { method: 'POST', body: buildSaleBody(payload) })
  return mapSaleReceipt(raw)
}
