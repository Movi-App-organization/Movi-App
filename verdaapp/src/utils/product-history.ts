import type { MovementType } from '../types/dashboard'
import { formatMoney } from './format'
import { parseApiMoney } from './money'

/** Un cambio de una edición, tal como lo manda la API (los montos vienen como "100.00"). */
export type RawHistoryChange = {
  field: string
  variantLabel?: string
  before: unknown
  after: unknown
}

const MAX_PHRASES = 3

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} u.`

const money = (value: unknown) => {
  try {
    return formatMoney(parseApiMoney(value as string | number))
  } catch {
    return String(value)
  }
}

function phrase(c: RawHistoryChange): string {
  const on = c.variantLabel ? ` ${c.variantLabel}` : ''
  switch (c.field) {
    case 'name':
      return `Nombre: ${String(c.before)} → ${String(c.after)}`
    case 'category':
      return `Categoría: ${String(c.before ?? '—')} → ${String(c.after ?? '—')}`
    case 'active':
      return c.after ? 'Producto activado' : 'Producto desactivado'
    case 'price':
      return `Precio${on}: ${money(c.before)} → ${money(c.after)}`
    case 'cost':
      return `Costo${on}: ${money(c.before)} → ${money(c.after)}`
    case 'stock':
      return `Stock${on}: ${String(c.before)} → ${String(c.after)}`
    case 'code':
      return `Código${on}: ${String(c.before)} → ${String(c.after)}`
    case 'variantActive':
      return c.after ? `Variante${on} activada` : `Variante${on} desactivada`
    case 'variantAdded':
      return `Variante nueva${on}`
    default:
      return `${c.field}${on}`
  }
}

/** Texto de una fila del historial del producto. Los textos los arma el front, no la API. */
export function describeHistory(entry: { type: MovementType; units: number; changes: RawHistoryChange[] }): string {
  if (entry.type === 'product_create') return entry.units ? `Alta del producto · ${signed(entry.units)}` : 'Alta del producto'
  if (entry.type === 'product_edit') {
    const phrases = entry.changes.map(phrase)
    if (phrases.length === 0) return 'Edición del producto'
    const shown = phrases.slice(0, MAX_PHRASES).join(' · ')
    const rest = phrases.length - MAX_PHRASES
    return rest > 0 ? `${shown} · +${rest} más` : shown
  }
  return signed(entry.units)
}
