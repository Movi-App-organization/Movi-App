import { ApiError } from '../../lib/api'
import type { MovementType } from '../../types/dashboard'
import type { StockShortage, VoidedMovement } from '../../types/trash'

/** Artículo + sustantivo de cada tipo, para los textos ("la venta", "el ingreso"). */
const NOUN: Record<MovementType, { article: 'la' | 'el'; noun: string }> = {
  sale: { article: 'la', noun: 'venta' },
  return: { article: 'la', noun: 'devolución' },
  stock_in: { article: 'el', noun: 'ingreso' },
  stock_out: { article: 'el', noun: 'egreso' },
  product_edit: { article: 'la', noun: 'edición' },
  product_create: { article: 'el', noun: 'alta' },
}

export const nounFor = (type: MovementType) => `${NOUN[type].article} ${NOUN[type].noun}`
/** "recuperarla" / "recuperarlo", "dejala" / "dejalo". */
export const pronounSuffix = (type: MovementType) => (NOUN[type].article === 'la' ? 'la' : 'lo')

const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? ''))

/** Texto informativo del efecto de recuperar. El efecto real lo hace la API. */
export function restoreEffectText(m: VoidedMovement): string {
  const head = m.type === 'sale' ? 'Vuelve al historial como venta activa' : 'Vuelve al historial'
  const deltas = m.stockDelta.filter((d) => d.delta !== 0)
  if (deltas.length === 0) {
    if (m.type === 'product_edit') return `${head} y se vuelven a aplicar sus cambios.`
    if (m.type === 'product_create') return `${head} y el producto vuelve a estar disponible para vender.`
    return `${head}.`
  }
  if (deltas.length > 3) return `${head} y se vuelve a ajustar el stock de ${deltas.length} productos.`
  const parts = deltas.map((d) => {
    const n = Math.abs(d.delta)
    return d.delta < 0
      ? `se ${n === 1 ? 'descuenta' : 'descuentan'} ${n} u. de ${d.name}`
      : `se ${n === 1 ? 'suma' : 'suman'} ${n} u. de ${d.name} al stock`
  })
  return `${head} y ${list(parts)}.`
}

/** 409 INSUFFICIENT_STOCK → los productos que no alcanzan. [] si es otro error. */
export function readShortages(err: unknown): StockShortage[] {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== 'INSUFFICIENT_STOCK' || !Array.isArray(err.details)) return []
  return err.details.flatMap((d): StockShortage[] => {
    const o = d as Partial<StockShortage> | null
    return o && typeof o.name === 'string' && typeof o.available === 'number' && typeof o.required === 'number'
      ? [{ variantId: o.variantId ?? o.name, name: o.name, available: o.available, required: o.required }]
      : []
  })
}

/** "Bolso tote lona Crudo tiene 0 u. en stock y la venta necesita 1." */
export function shortageMessage(type: MovementType, shortages: StockShortage[]): string {
  return shortages.map((s) => `${s.name} tiene ${s.available} u. en stock y ${nounFor(type)} necesita ${s.required}.`).join(' ')
}
