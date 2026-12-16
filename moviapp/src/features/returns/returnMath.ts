import { z } from 'zod'
import type { PaymentMethod, PaymentRow } from '../../types/sales'
import { RETURN_REASONS } from '../../types/returns'
import type { ReturnReason, SaleDetail, SaleLineDetail, SaleSummary } from '../../types/returns'

/** Toda la plata va en pesos enteros. Los productos intermedios usan BigInt: sin errores de coma flotante. */
export function mulDivFloor(a: number, b: number, c: number): number {
  if (c <= 0 || a <= 0 || b <= 0) return 0
  return Number((BigInt(a) * BigInt(b)) / BigInt(c))
}

/** Crédito por unidad: el floor va POR UNIDAD (igual que la API) y después se multiplica. */
export function unitCredit(line: SaleLineDetail, sale: Pick<SaleDetail, 'total' | 'subtotal'>): number {
  return mulDivFloor(line.lineTotal, sale.total, line.quantity * sale.subtotal)
}

export const maxReturnable = (l: SaleLineDetail) => Math.max(0, l.quantity - l.returned)

/** Venta activa, pagada y entregada. */
export const isSettled = (s: Pick<SaleSummary, 'status' | 'paymentStatus' | 'deliveryStatus'>) =>
  s.status === 'active' && s.paymentStatus === 'paid' && s.deliveryStatus === 'delivered'

/** Reemplazo con el descuento general de la venta original: floor sobre el total. */
export const replacementNet = (replacementSubtotal: number, sale: Pick<SaleDetail, 'total' | 'subtotal'>) =>
  mulDivFloor(replacementSubtotal, sale.total, sale.subtotal)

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

export type ReturnTotals = {
  units: number
  credit: number
  replacementSubtotal: number
  /** Reemplazo ya con el descuento de la venta original (si se aplica). */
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
  for (const l of sale?.lines ?? []) {
    const q = qty[String(l.variantId)] ?? 0
    units += q
    credit += sale ? unitCredit(l, sale) * q : 0
  }
  const replacementSubtotal = exchange ? replacement.reduce((a, r) => a + r.price * r.quantity, 0) : 0
  const net = exchange && sale && keepDiscount && hasGeneralDiscount(sale) ? replacementNet(replacementSubtotal, sale) : replacementSubtotal
  return {
    units,
    credit,
    replacementSubtotal,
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
