import { apiFetch } from '../lib/api'
import type { ListVoidedParams, VoidedPage } from '../types/trash'
import { mapVoidedPage } from './movements-mappers'
import type { RawPage, RawTrashRow } from './movements-mappers'
import { MOVEMENTS_PAGE_SIZE } from './movements-service'

/** Solo admin. "Todos" = todos los tipos; "Productos" = alta y edición. */
export async function listVoided(params: ListVoidedParams): Promise<VoidedPage> {
  const query = new URLSearchParams({ page: String(params.page), limit: String(MOVEMENTS_PAGE_SIZE) })
  if (params.type !== 'all') query.set('type', params.type)
  if (params.q) query.set('q', params.q)
  return mapVoidedPage(await apiFetch<RawPage<RawTrashRow>>(`/movements/trash?${query.toString()}`))
}

export async function restoreMovement(id: string | number): Promise<void> {
  await apiFetch(`/movements/${encodeURIComponent(String(id))}/restore`, { method: 'POST', body: {} })
}
