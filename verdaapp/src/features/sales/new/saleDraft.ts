import type { Discount, PaymentMethod, PaymentRow, SaleLine } from '../../../types/sales'
import { MAX_AMOUNT, METHODS } from './saleMath'

export type DeliveryChoice = 'delivered' | 'pending'

export type SaleDraft = {
  items: SaleLine[]
  general: Discount
  customer: { name: string; phone: string }
  delivery: DeliveryChoice
  payments: PaymentRow[]
  step: 'order' | 'payment'
}

export const EMPTY_SALE: SaleDraft = {
  items: [],
  general: { type: 'percent', value: 0 },
  customer: { name: '', phone: '' },
  delivery: 'delivered',
  payments: [],
  step: 'order',
}

export const isSaleEmpty = (d: SaleDraft) =>
  d.items.length === 0 &&
  d.payments.length === 0 &&
  d.general.value === 0 &&
  d.customer.name === '' &&
  d.customer.phone === '' &&
  d.delivery === 'delivered'

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

function parseDiscount(raw: unknown): Discount | null {
  const o = raw as { type?: unknown; value?: unknown } | null
  if ((o?.type !== 'percent' && o?.type !== 'amount') || !isInt(o.value, 0, MAX_AMOUNT)) return null
  return { type: o.type, value: o.value }
}

/** Valida el borrador guardado: si algo no cuadra, se descarta entero (no se arma una venta a medias). */
export function parseSaleDraft(raw: unknown): SaleDraft | null {
  const o = raw as Record<string, unknown> | null
  if (!o || !Array.isArray(o.items) || !Array.isArray(o.payments)) return null
  const general = parseDiscount(o.general)
  const c = o.customer as { name?: unknown; phone?: unknown } | null
  if (!general || typeof c?.name !== 'string' || typeof c.phone !== 'string') return null
  if (o.delivery !== 'delivered' && o.delivery !== 'pending') return null

  const items: SaleLine[] = []
  for (const it of o.items as Record<string, unknown>[]) {
    const discount = parseDiscount(it?.discount)
    const okVariant =
      (typeof it?.variantId === 'string' || typeof it?.variantId === 'number') &&
      typeof it.productName === 'string' &&
      typeof it.label === 'string' &&
      typeof it.code === 'string'
    if (!okVariant || !discount || !isInt(it.stock, 0, MAX_AMOUNT) || !isInt(it.price, 0, MAX_AMOUNT)) return null
    if (!isInt(it.quantity, 1, MAX_AMOUNT)) return null
    items.push({
      variantId: it.variantId as string | number,
      productName: it.productName as string,
      label: it.label as string,
      code: it.code as string,
      stock: it.stock,
      price: it.price,
      quantity: it.quantity,
      discount,
      ...(typeof it.reserved === 'number' ? { reserved: it.reserved } : {}),
      ...(it.isBackorder === true ? { isBackorder: true } : {}),
    })
  }
  const methods = METHODS.map((m) => m.value)
  const payments: PaymentRow[] = []
  for (const p of o.payments as Record<string, unknown>[]) {
    if (typeof p?.id !== 'string' || !methods.includes(p.method as PaymentMethod) || !isInt(p.amount, 0, MAX_AMOUNT)) return null
    payments.push({ id: p.id, method: p.method as PaymentMethod, amount: p.amount })
  }
  return {
    items,
    general,
    customer: { name: c.name, phone: c.phone },
    delivery: o.delivery,
    payments,
    step: o.step === 'payment' && items.length > 0 ? 'payment' : 'order',
  }
}
