import type { TrashFilters, TrashTypeFilter } from '../../types/trash'

export const TRASH_CHIPS: { value: TrashTypeFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'sale', label: 'Ventas' },
  { value: 'stock_in', label: 'Ingresos' },
  { value: 'stock_out', label: 'Egresos' },
  { value: 'return', label: 'Devoluciones' },
  { value: 'product', label: 'Productos' },
]

const VALUES = TRASH_CHIPS.map((c) => c.value)

export function readTrashFilters(params: URLSearchParams): TrashFilters {
  const type = params.get('tipo') as TrashTypeFilter
  return { q: params.get('q') ?? '', type: VALUES.includes(type) ? type : 'all' }
}

export function writeTrashFilters(prev: URLSearchParams, f: TrashFilters): URLSearchParams {
  const p = new URLSearchParams(prev)
  if (f.q) p.set('q', f.q)
  else p.delete('q')
  if (f.type !== 'all') p.set('tipo', f.type)
  else p.delete('tipo')
  return p
}

export const hasTrashFilters = (f: TrashFilters) => f.q.trim() !== '' || f.type !== 'all'
