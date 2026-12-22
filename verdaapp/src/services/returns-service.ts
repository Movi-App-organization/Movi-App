import { ApiError, apiFetch } from '../lib/api'
import { buildReturnBody, mapReturnResult, mapSaleDetail, mapSaleRow } from './returns-mappers'
import type { RawReturnResult, RawSaleDetail, RawSaleRow } from './returns-mappers'
import type { CreateReturnPayload, ReturnResult, SaleDetail, SaleSummary } from '../types/returns'

/** Ventas activas, de la más nueva a la más vieja, o búsqueda por número / cliente (la API ignora tildes). */
export async function searchSales(params: { q: string; limit: number }): Promise<SaleSummary[]> {
  const query = new URLSearchParams({ status: 'active', limit: String(params.limit) })
  if (params.q) query.set('q', params.q)
  const res = await apiFetch<{ items: RawSaleRow[] }>(`/sales?${query.toString()}`)
  return res.items.map(mapSaleRow)
}

/** Detalle con líneas, lo ya devuelto de cada una y estados de pago y entrega. */
export async function getSale(id: string | number): Promise<SaleDetail> {
  return mapSaleDetail(await apiFetch<RawSaleDetail>(`/sales/${id}`))
}

/**
 * 201: devolución registrada, con los montos finales de la API. Errores: 409 SALE_NOT_SETTLED,
 * 409 INSUFFICIENT_STOCK (stock del reemplazo), 400 RETURN_EXCEEDS_SOLD (ya se devolvió antes).
 */
export async function createReturn(payload: CreateReturnPayload): Promise<ReturnResult> {
  const raw = await apiFetch<RawReturnResult>(`/sales/${payload.saleId}/returns`, {
    method: 'POST',
    body: buildReturnBody(payload),
  })
  return mapReturnResult(raw)
}

export const isReturnExceeded = (err: unknown) => err instanceof ApiError && err.status === 400 && err.code === 'RETURN_EXCEEDS_SOLD'
