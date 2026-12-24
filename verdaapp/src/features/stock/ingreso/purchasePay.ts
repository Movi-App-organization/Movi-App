import type { PaymentStatus } from '../../../types/dashboard'
import type { ExtraCost, PayDraft, PaymentPayload } from '../../../types/stock'
import { parsePrice } from '../../../utils/product-form'
import { METHODS } from '../../sales/new/saleMath'

export const MAX_SUPPLIER = 100
export const GOODS_ID = 'goods'
export const EMPTY_PAY: PayDraft = { method: 'cash', amount: '' }

export type PayRow = { id: string; name: string; total: number; pay: PayDraft }

const amountOf = (p: PayDraft) => parsePrice(p.amount) ?? 0

/** Vacío no es error: queda como deuda. */
export function payError(p: PayDraft, total: number): string | undefined {
  if (!p.amount.trim()) return undefined
  const amount = parsePrice(p.amount)
  if (amount === null) return 'Monto inválido: va en pesos enteros.'
  return amount > total ? 'Supera el total. Corregí el monto.' : undefined
}

export function payStatus(paid: number, total: number): PaymentStatus {
  if (paid >= total) return 'paid'
  return paid > 0 ? 'partial' : 'pending'
}

/** Lo que hay para pagar: la mercadería y cada adicional. Lo que vale $0 no aparece. */
export function payRows(goods: number, goodsPay: PayDraft, extras: ExtraCost[]): PayRow[] {
  return [
    { id: GOODS_ID, name: 'Mercadería', total: goods, pay: goodsPay },
    ...extras.map((e) => ({
      id: e.id,
      name: e.concept.trim() || 'Costo sin nombre',
      total: parsePrice(e.amount) ?? 0,
      pay: e.pay ?? EMPTY_PAY,
    })),
  ].filter((r) => r.total > 0)
}

export const paidNow = (rows: PayRow[]) => rows.reduce((sum, r) => sum + Math.min(amountOf(r.pay), r.total), 0)

export function toPaymentPayload(p?: PayDraft): PaymentPayload | undefined {
  const amount = p ? amountOf(p) : 0
  return p && amount > 0 ? { method: p.method, amount } : undefined
}

/** Lee un pago del borrador. Uno viejo o roto arranca vacío. */
export function parsePay(raw: unknown): PayDraft {
  const o = raw as Record<string, unknown> | null | undefined
  const method = METHODS.find((m) => m.value === o?.method)?.value
  return method && typeof o?.amount === 'string' ? { method, amount: o.amount } : EMPTY_PAY
}
