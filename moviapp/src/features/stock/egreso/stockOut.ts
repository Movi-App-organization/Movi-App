import { ApiError } from '../../../lib/api'
import type { StockLine } from '../../../types/stock'
import { parseLines } from '../shared/stockLines'

export const REASONS = ['Pérdida', 'Rotura', 'Uso interno', 'Otro'] as const
export type Reason = (typeof REASONS)[number]

export const REASON_MAX = 255
const SEP = ' · '

export type OutDraft = { items: StockLine[]; reason: Reason | ''; detail: string }
export const EMPTY_OUT: OutDraft = { items: [], reason: '', detail: '' }
export const isOutEmpty = (d: OutDraft) => d.items.length === 0 && d.reason === '' && d.detail === ''

export function parseOutDraft(raw: unknown): OutDraft | null {
  const o = raw as { items?: unknown; reason?: unknown; detail?: unknown } | null
  const items = parseLines(o?.items)
  if (!items) return null
  const reason = REASONS.find((r) => r === o?.reason) ?? ''
  return { items, reason, detail: typeof o?.detail === 'string' ? o.detail : '' }
}

/** movements.reason = motivo + (detalle ? " · " + detalle : ""), máximo 255. */
export function buildReason(reason: Reason, detail: string): string {
  const d = detail.trim()
  return d ? `${reason}${SEP}${d}` : reason
}

/** Caracteres que admite el detalle según el motivo elegido. */
export const detailLimit = (reason: Reason | '') => REASON_MAX - (reason ? reason.length + SEP.length : 0)

/** Cantidad mayor al disponible. */
export const isOver = (l: StockLine) => l.quantity > l.stock

export const overMessage = (l: StockLine) =>
  `La cantidad supera el stock disponible (${l.stock} u.). Bajala para continuar.`

export type StockConflict = { variantId: string | number; available: number }

/** 409 del servidor: no alcanza el stock. `details` = [{ variantId, available }] (TODO(api): confirmar el formato). */
export function readStockConflicts(err: unknown): StockConflict[] {
  if (!(err instanceof ApiError) || err.status !== 409 || !Array.isArray(err.details)) return []
  return err.details.flatMap((d): StockConflict[] => {
    const o = d as Partial<StockConflict> | null
    return o && o.variantId !== undefined && typeof o.available === 'number'
      ? [{ variantId: o.variantId, available: o.available }]
      : []
  })
}

/** Por qué no se puede confirmar (el primero que aplique), o null. */
export function blockReason(d: OutDraft): { text: string; danger: boolean } | null {
  if (d.items.some(isOver)) return { text: 'Corregí las cantidades marcadas en rojo.', danger: true }
  if (d.items.length === 0) return { text: 'Agregá al menos un producto.', danger: false }
  if (!d.reason) return { text: 'Elegí el motivo del egreso.', danger: false }
  if (d.detail.trim().length > detailLimit(d.reason)) return { text: 'Acortá el detalle.', danger: true }
  return null
}
