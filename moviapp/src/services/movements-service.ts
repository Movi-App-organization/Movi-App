import { ApiError, apiDownload, apiFetch } from '../lib/api'
import type { NotReverted } from '../utils/not-reverted'
import type { AddPaymentPayload, AddPurchasePaymentPayload, MovementDetail, VoidPayload } from '../types/movement-detail'
import type { MovementExportParams, MovementsPage, MovementUser, SearchMovementsParams } from '../types/movements'
import { mapMovementDetail, mapMovementsPage, mapUsers } from './movements-mappers'
import type { RawMovementDetail, RawMovementRow, RawPage } from './movements-mappers'

export const MOVEMENTS_PAGE_SIZE = 30

/** Filtros del historial → query de la API. "Pendientes" es solo de ventas activas; "Anulados" son solo
 *  los anulados; el resto incluye anulados (se ven con su estado). */
function addFilters(query: URLSearchParams, params: MovementExportParams): URLSearchParams {
  if (params.money || params.excludeExchange) {
    // Los totales de Inicio cuentan solo activos (el default de la API): no va status=all.
    if (params.money) query.set(params.money, '1')
    if (params.excludeExchange) query.set('excludeExchange', '1')
    if (params.type !== 'all') query.set('type', params.type)
  } else if (params.type === 'voided') {
    query.set('status', 'voided')
  } else if (params.type === 'pending' || params.type === 'purchase_unpaid') {
    query.set('type', params.type)
  } else {
    query.set('status', 'all')
    if (params.type !== 'all') query.set('type', params.type)
  }
  if (params.q) query.set('q', params.q)
  if (params.from) query.set('from', params.from)
  if (params.to) query.set('to', params.to)
  if (params.userId) query.set('userId', params.userId)
  if (params.productId) query.set('productId', params.productId)
  return query
}

export function buildMovementsQuery(params: SearchMovementsParams): URLSearchParams {
  return addFilters(new URLSearchParams({ page: String(params.page), limit: String(MOVEMENTS_PAGE_SIZE) }), params)
}

/** Lo mismo que se ve en el historial, sin paginado. */
export const exportMovements = (params: MovementExportParams) =>
  apiDownload(`/movements/export?${addFilters(new URLSearchParams(), params).toString()}`)

export async function searchMovements(params: SearchMovementsParams): Promise<MovementsPage> {
  const raw = await apiFetch<RawPage<RawMovementRow>>(`/movements?${buildMovementsQuery(params).toString()}`)
  return mapMovementsPage(raw)
}

export async function listMovementUsers(): Promise<MovementUser[]> {
  return mapUsers(await apiFetch<{ id: number; name: string }[]>('/users'))
}

/** `null` = el movimiento no existe (404 real). */
export async function getMovement(id: string | number): Promise<MovementDetail | null> {
  try {
    return mapMovementDetail(await apiFetch<RawMovementDetail>(`/movements/${encodeURIComponent(String(id))}`))
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export async function addSalePayment(saleId: string | number, payload: AddPaymentPayload): Promise<void> {
  await apiFetch(`/sales/${encodeURIComponent(String(saleId))}/payments`, {
    method: 'POST',
    body: { method: payload.method, amount: payload.amount },
  })
}

const purchasePath = (id: string | number) => `/purchases/${encodeURIComponent(String(id))}/payments`

export async function addPurchasePayment(id: string | number, payload: AddPurchasePaymentPayload): Promise<void> {
  await apiFetch(purchasePath(id), {
    method: 'POST',
    body: { method: payload.method, amount: payload.amount, extraCostId: payload.extraCostId },
  })
}

export async function voidPurchasePayment(id: string | number, paymentId: string | number, payload: VoidPayload): Promise<void> {
  await apiFetch(`${purchasePath(id)}/${encodeURIComponent(String(paymentId))}/void`, {
    method: 'POST',
    body: { reason: payload.reason },
  })
}

/** Sin `itemIds`, entrega todo lo pendiente. */
export async function markSaleDelivered(saleId: string | number, itemIds?: number[]): Promise<void> {
  await apiFetch(`/sales/${encodeURIComponent(String(saleId))}/deliver`, {
    method: 'POST',
    ...(itemIds ? { body: { itemIds } } : {}),
  })
}

/** Devuelve lo que no se pudo revertir (vacío si volvió todo). */
export async function voidMovement(id: string | number, payload: VoidPayload): Promise<NotReverted[]> {
  const raw = await apiFetch<{ notReverted?: NotReverted[] } | null>(`/movements/${encodeURIComponent(String(id))}/void`, {
    method: 'POST',
    body: { reason: payload.reason },
  })
  return raw?.notReverted ?? []
}
