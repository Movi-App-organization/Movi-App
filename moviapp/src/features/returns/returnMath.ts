import { z } from 'zod'
import type { PaymentMethod, PaymentRow } from '../../types/sales'
import { RETURN_REASONS } from '../../types/returns'
import type { ReturnReason, SaleDetail, SaleLayer, SaleLineDetail, SaleSummary } from '../../types/returns'

/** Toda la plata va en pesos enteros. Los productos intermedios usan BigInt: sin errores de coma flotante. */
export function mulDivFloor(a: number, b: number, c: number): number {
  if (c <= 0 || a <= 0 || b <= 0) return 0
  return Number((BigInt(a) * BigInt(b)) / BigInt(c))
}

/** Crédito por unidad de una capa: el floor va POR UNIDAD (igual que la API) y después se multiplica. */
export function layerCredit(layer: SaleLayer, sale: Pick<SaleDetail, 'total' | 'subtotal'>): number {
  return mulDivFloor(layer.lineTotal, sale.total, layer.quantity * sale.subtotal)
}

/** Tramo de unidades devueltas con su precio de lista y su crédito por unidad. */
export type Segment = { quantity: number; listUnit: number; creditUnit: number }

/**
 * Las `quantity` unidades a devolver de una variante, saltando las ya devueltas: se consumen en el orden
 * de las capas (misma regla que `unitSegments` de la API).
 */
export function returnSegments(line: SaleLineDetail, sale: Pick<SaleDetail, 'total' | 'subtotal'>, quantity: number): Segment[] {
  let skip = line.returned
  let left = quantity
  const segments: Segment[] = []
  for (const layer of line.layers) {
    const available = Math.max(0, layer.quantity - skip)
    skip = Math.max(0, skip - layer.quantity)
    const used = Math.min(left, available)
    if (used > 0) segments.push({ quantity: used, listUnit: layer.unitPrice, creditUnit: layerCredit(layer, sale) })
    left -= used
  }
  return segments
}

/** Crédito de `quantity` unidades de la línea. */
export const lineCredit = (line: SaleLineDetail, sale: Pick<SaleDetail, 'total' | 'subtotal'>, quantity: number) =>
  returnSegments(line, sale, quantity).reduce((sum, s) => sum + s.creditUnit * s.quantity, 0)

export const maxReturnable = (l: SaleLineDetail) => Math.max(0, l.quantity - l.returned)

/** Venta activa, pagada y entregada. */
export const isSettled = (s: Pick<SaleSummary, 'status' | 'paymentStatus' | 'deliveryStatus'>) =>
  s.status === 'active' && s.paymentStatus === 'paid' && s.deliveryStatus === 'delivered'

/**
 * Reemplazo con el descuento heredado de lo devuelto: proporción = crédito ÷ precio de lista de lo
 * devuelto (antes de cualquier descuento), así que cuenta el descuento de producto y el general.
 * neto = piso(subtotal del reemplazo × crédito ÷ lista). Sin precio de lista no hay proporción.
 */
export const replacementNet = (replacementSubtotal: number, credit: number, listReturned: number) =>
  listReturned > 0 ? mulDivFloor(replacementSubtotal, credit, listReturned) : replacementSubtotal

/** La venta tuvo algún descuento: de línea o general. Hasta entonces no hay nada que heredar. */
export const saleHasDiscount = (sale: Pick<SaleDetail, 'total' | 'subtotal' | 'lines'>) =>
  sale.total < sale.subtotal || sale.lines.some((l) => l.layers.some((p) => p.lineTotal < p.unitPrice * p.quantity))

/** El descuento general solo existe si la venta cobró menos que su subtotal. */
export const hasGeneralDiscount = (sale: Pick<SaleDetail, 'total' | 'subtotal'>) => sale.total < sale.subtotal

export type ReplacementLine = {
  variantId: string | number
  productName: string
  label: string
  code: string
  stock: number
  price: number
  quantity: number
}

/** Tramo de una línea de reemplazo con su precio: `original` si es el precio de lista de la venta. */
export type PricedPart = { quantity: number; unitPrice: number; original: boolean }

/**
 * Cambio por la MISMA variante que se devuelve: hasta la cantidad devuelta va al precio de lista de la
 * venta original; las unidades de más y las otras variantes, al precio de hoy (igual que la API).
 */
export function priceReplacement(replacement: ReplacementLine[], returned: Map<string, Segment[]>): Record<string, PricedPart[]> {
  const result: Record<string, PricedPart[]> = {}
  for (const r of replacement) {
    const key = String(r.variantId)
    const tramos = (returned.get(key) ?? []).map((s) => ({ ...s }))
    const parts: PricedPart[] = []
    let left = r.quantity
    while (left > 0 && tramos.length > 0) {
      const used = Math.min(left, tramos[0].quantity)
      parts.push({ quantity: used, unitPrice: tramos[0].listUnit, original: true })
      left -= used
      tramos[0].quantity -= used
      if (tramos[0].quantity === 0) tramos.shift()
    }
    if (left > 0) parts.push({ quantity: left, unitPrice: r.price, original: false })
    result[key] = parts
  }
  return result
}

export type ReturnTotals = {
  units: number
  credit: number
  /** Precio de lista de lo devuelto (precio × cantidad, antes de cualquier descuento). */
  listReturned: number
  replacementSubtotal: number
  /** Cada línea de reemplazo con sus tramos de precio (por variantId). */
  replacementParts: Record<string, PricedPart[]>
  /** Reemplazo ya con el descuento heredado de lo devuelto (si se aplica). */
  replacementNet: number
  discount: number
  /** A cobrar por la diferencia. */
  charge: number
  /** A devolver al cliente. */
  refund: number
}

export function computeReturn(args: {
  sale: SaleDetail | null
  qty: Record<string, number>
  exchange: boolean
  replacement: ReplacementLine[]
  keepDiscount: boolean
}): ReturnTotals {
  const { sale, qty, exchange, replacement, keepDiscount } = args
  let units = 0
  let credit = 0
  let listReturned = 0
  const returned = new Map<string, Segment[]>()
  for (const l of sale?.lines ?? []) {
    const q = qty[String(l.variantId)] ?? 0
    units += q
    if (!sale || q === 0) continue
    const segments = returnSegments(l, sale, q)
    returned.set(String(l.variantId), segments)
    for (const s of segments) {
      credit += s.creditUnit * s.quantity
      listReturned += s.listUnit * s.quantity
    }
  }
  const replacementParts = exchange ? priceReplacement(replacement, returned) : {}
  const replacementSubtotal = Object.values(replacementParts).reduce(
    (a, parts) => a + parts.reduce((b, p) => b + p.unitPrice * p.quantity, 0),
    0,
  )
  const net = exchange && keepDiscount ? replacementNet(replacementSubtotal, credit, listReturned) : replacementSubtotal
  return {
    units,
    credit,
    listReturned,
    replacementSubtotal,
    replacementParts,
    replacementNet: net,
    discount: replacementSubtotal - net,
    charge: exchange ? Math.max(0, net - credit) : 0,
    refund: exchange ? Math.max(0, credit - net) : credit,
  }
}

/** Texto sin tildes ni mayúsculas, para comparar. */
export const normalizeText = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

export const REASON_MIN = 3
export const REASON_MAX = 255
const SEP = ' · '

export function buildReason(reason: ReturnReason, detail: string): string {
  const d = detail.trim()
  return d ? `${reason}${SEP}${d}` : reason
}

export const reasonSchema = z
  .object({ reason: z.string(), detail: z.string() })
  .superRefine((v, ctx) => {
    if (!(RETURN_REASONS as readonly string[]).includes(v.reason)) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Elegí un motivo.' })
      return
    }
    const detail = v.detail.trim()
    if (v.reason === 'Otro' && detail.length < REASON_MIN) {
      ctx.addIssue({ code: 'custom', path: ['detail'], message: 'Contá brevemente el motivo (mínimo 3 letras).' })
    } else if (buildReason(v.reason as ReturnReason, detail).length > REASON_MAX) {
      ctx.addIssue({ code: 'custom', path: ['detail'], message: 'El detalle es demasiado largo.' })
    }
  })
export type ReasonForm = z.infer<typeof reasonSchema>

export type PaymentSplit = { paid: number; rest: number; over: number }
export const splitPayments = (target: number, rows: PaymentRow[]): PaymentSplit => {
  const paid = rows.reduce((a, p) => a + p.amount, 0)
  return { paid, rest: Math.max(0, target - paid), over: Math.max(0, paid - target) }
}

export type { PaymentMethod }
