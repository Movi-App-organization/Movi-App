import type { DateRange, MovementFilters, MovementTypeFilter } from '../../types/movements'

export const TYPE_CHIPS: { value: MovementTypeFilter; label: string; adminOnly?: boolean }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'sale', label: 'Ventas' },
  { value: 'return', label: 'Devoluciones' },
  { value: 'stock_in', label: 'Compras' },
  { value: 'stock_out', label: 'Egresos' },
  { value: 'product', label: 'Productos' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'purchase_unpaid', label: 'Compras sin pagar', adminOnly: true },
  { value: 'voided', label: 'Anulados' },
]

export const RANGE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: 'today', label: 'Hoy' },
  { value: '7d', label: 'Últimos 7 días' },
  { value: 'month', label: 'Este mes' },
  { value: 'custom', label: 'Elegir fechas…' },
]

export const DEFAULT_FILTERS: MovementFilters = { q: '', type: 'all', range: '7d', from: '', to: '', userId: null, productId: null }

export const typeChips = (isAdmin: boolean) => TYPE_CHIPS.filter((c) => isAdmin || !c.adminOnly)
const RANGE_VALUES = RANGE_OPTIONS.map((o) => o.value)
const YMD = /^\d{4}-\d{2}-\d{2}$/

export function readFilters(params: URLSearchParams, isAdmin: boolean): MovementFilters {
  const type = params.get('tipo') as MovementTypeFilter
  const range = params.get('fecha') as DateRange
  const from = params.get('desde') ?? ''
  const to = params.get('hasta') ?? ''
  const validFrom = YMD.test(from) ? from : ''
  const validTo = YMD.test(to) ? to : ''
  const money = !isAdmin ? null : params.get('collected') === '1' ? 'collected' : params.get('purchasePaid') === '1' ? 'purchasePaid' : null
  return {
    ...(money ? { money } : {}),
    ...(params.get('excludeExchange') === '1' ? { excludeExchange: true } : {}),
    q: params.get('q') ?? '',
    type: typeChips(isAdmin).some((c) => c.value === type) ? type : 'all',
    range: RANGE_VALUES.includes(range) ? range : '7d',
    // Desde nunca es mayor que Hasta: si la URL lo trae al revés, se descarta Hasta.
    from: validFrom,
    to: validFrom && validTo && validFrom > validTo ? '' : validTo,
    userId: isAdmin ? params.get('usuario') || null : null,
    productId: /^\d+$/.test(params.get('producto') ?? '') ? params.get('producto') : null,
  }
}

export function writeFilters(prev: URLSearchParams, f: MovementFilters): URLSearchParams {
  const p = new URLSearchParams(prev)
  const set = (key: string, value: string | null) => (value ? p.set(key, value) : p.delete(key))
  set('q', f.q)
  set('tipo', f.type === 'all' ? null : f.type)
  set('fecha', f.range === '7d' ? null : f.range)
  set('desde', f.range === 'custom' ? f.from : null)
  set('hasta', f.range === 'custom' ? f.to : null)
  set('usuario', f.userId)
  set('producto', f.productId)
  set('collected', f.money === 'collected' ? '1' : null)
  set('purchasePaid', f.money === 'purchasePaid' ? '1' : null)
  set('excludeExchange', f.excludeExchange ? '1' : null)
  return p
}

/** Cuenta la búsqueda, el tipo, la fecha (distinta de "Últimos 7 días") y el usuario. */
export function countActive(f: MovementFilters): number {
  return (f.q.trim() ? 1 : 0) + (f.type !== 'all' ? 1 : 0) + (f.range !== '7d' ? 1 : 0) + (f.userId ? 1 : 0) + (f.productId ? 1 : 0) + (f.money || f.excludeExchange ? 1 : 0)
}

/** Elegir un tipo de movimiento sale de la lista de Inicio; cambiar fechas o buscar, no. */
export function applyFilterChange(f: MovementFilters, next: Partial<MovementFilters>): MovementFilters {
  return { ...f, ...(next.type !== undefined ? { money: undefined, excludeExchange: undefined } : {}), ...next }
}

/** Aplica un cambio de fechas manteniendo Desde <= Hasta. */
export function withDates(f: MovementFilters, next: { from?: string; to?: string }): Partial<MovementFilters> {
  let from = next.from ?? f.from
  let to = next.to ?? f.to
  if (from && to && from > to) {
    if (next.from !== undefined) to = from
    else from = to
  }
  return { from, to }
}
