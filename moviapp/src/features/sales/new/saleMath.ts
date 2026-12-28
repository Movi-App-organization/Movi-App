import { z } from 'zod'
import type { Discount, PaymentMethod, PaymentRow, PaymentStatus, SaleLine, SaleVariant } from '../../../types/sales'

/** Toda la plata va en pesos enteros: los porcentajes se truncan al peso (Math.floor). */

export const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'debit', label: 'Débito' },
  { value: 'credit', label: 'Crédito' },
  { value: 'transfer', label: 'Transferencia' },
]
export const methodLabel = (m: PaymentMethod) => METHODS.find((x) => x.value === m)?.label ?? m

/** Tope de cantidades/montos para que nada se salga de un entero seguro. */
export const MAX_AMOUNT = 999_999_999

/** Solo dígitos → entero ≥ 0. */
export function parseInteger(text: string): number {
  const digits = text.replace(/\D/g, '').slice(0, 9)
  return digits ? Number(digits) : 0
}

/** Descuento en pesos sobre una base: % truncado al peso, o monto fijo; nunca supera la base. */
export function discountAmount(base: number, d: Discount): number {
  if (base <= 0 || d.value <= 0) return 0
  const raw = d.type === 'percent' ? Math.floor((base * Math.min(100, d.value)) / 100) : Math.floor(d.value)
  return Math.min(base, raw)
}

export const lineGross = (l: SaleLine) => l.price * l.quantity
export const lineDiscount = (l: SaleLine) => discountAmount(lineGross(l), l.discount)
export const lineNet = (l: SaleLine) => lineGross(l) - lineDiscount(l)

export type Totals = {
  subtotal: number
  itemDiscount: number
  generalDiscount: number
  total: number
  units: number
}

export function computeTotals(lines: SaleLine[], general: Discount): Totals {
  let subtotal = 0
  let itemDiscount = 0
  let units = 0
  for (const l of lines) {
    subtotal += lineGross(l)
    itemDiscount += lineDiscount(l)
    units += l.quantity
  }
  const base = subtotal - itemDiscount
  const generalDiscount = discountAmount(base, general)
  return { subtotal, itemDiscount, generalDiscount, total: base - generalDiscount, units }
}

/** Redondeo hacia abajo a la centena. null si el total ya termina en 00 (o es menor a $ 100). */
export function roundTarget(total: number): number | null {
  const target = Math.floor(total / 100) * 100
  return total >= 100 && target !== total ? target : null
}

/** Suma la diferencia al descuento general, que pasa a ser un monto fijo en $. */
export function applyRounding(totals: Totals, target: number): Discount {
  return { type: 'amount', value: totals.generalDiscount + (totals.total - target) }
}

export function paidOf(payments: PaymentRow[]): number {
  return payments.reduce((a, p) => a + p.amount, 0)
}

export type Payment = { paid: number; rest: number; over: number; status: PaymentStatus }

export function computePayment(total: number, payments: PaymentRow[]): Payment {
  const paid = paidOf(payments)
  return {
    paid,
    rest: Math.max(0, total - paid),
    over: Math.max(0, paid - total),
    status: total === 0 || paid >= total ? 'paid' : paid > 0 ? 'partial' : 'pending',
  }
}

/** Teléfono: dígitos, espacios, guiones y "+" inicial; entre 6 y 15 dígitos. */
export function phoneError(raw: string): string | null {
  const v = raw.trim()
  if (!v) return 'Escribí el teléfono del cliente.'
  if (!/^\+?[\d\s-]+$/.test(v)) return 'El teléfono solo puede tener números.'
  const digits = v.replace(/\D/g, '').length
  if (digits < 6 || digits > 15) return 'El teléfono debe tener entre 6 y 15 dígitos.'
  return null
}

/** El teléfono se manda sin espacios ni guiones (conserva el "+" inicial). */
export const normalizePhone = (raw: string) => raw.trim().replace(/[\s-]/g, '')

export const customerSchema = z.object({
  name: z.string().trim().min(1, 'Escribí el nombre del cliente.').max(100, 'El nombre es demasiado largo.'),
  phone: z.string().superRefine((v, ctx) => {
    const message = phoneError(v)
    if (message) ctx.addIssue({ code: 'custom', message })
  }),
})
export type CustomerForm = z.infer<typeof customerSchema>

export const lineKey = (l: Pick<SaleLine, 'variantId' | 'isBackorder'>) => `${l.variantId}:${l.isBackorder ? 'encargo' : 'normal'}`

const findLine = (lines: SaleLine[], v: SaleVariant, isBackorder: boolean) =>
  lines.find((l) => String(l.variantId) === String(v.variantId) && Boolean(l.isBackorder) === isBackorder)

/** Qué hacer al agregar una variante: sumar a la fila normal, a la de encargo, o preguntar antes. */
export function planAdd(lines: SaleLine[], v: SaleVariant): 'normal' | 'backorder' | 'ask' {
  if (v.stock > (findLine(lines, v, false)?.quantity ?? 0)) return 'normal'
  return findLine(lines, v, true) ? 'backorder' : 'ask'
}

/** Agrega la variante (cantidad 1) o suma una unidad. La fila normal no pasa el stock; la de encargo no tiene tope. */
export function addSaleLine(lines: SaleLine[], v: SaleVariant, isBackorder = false): SaleLine[] {
  const { variantId, productName, label, code, stock, reserved, price } = v
  // El stock y el precio recién leídos valen para las dos filas de la variante.
  const fresh = lines.map((l) => (String(l.variantId) === String(variantId) ? { ...l, stock, reserved, price } : l))
  const found = findLine(fresh, v, isBackorder)
  if (!found) {
    const line: SaleLine = { variantId, productName, label, code, stock, reserved, price, quantity: 1, discount: { type: 'percent', value: 0 } }
    return [isBackorder ? { ...line, isBackorder } : line, ...fresh]
  }
  const quantity = isBackorder ? found.quantity + 1 : Math.min(Math.max(stock, 1), found.quantity + 1)
  return fresh.map((l) => (l === found ? { ...l, quantity } : l))
}

/** La tilde "Por encargo" se puede cambiar si no hay otra fila de la variante y, al destildar, alcanza el stock. */
export function canToggleBackorder(lines: SaleLine[], line: SaleLine): boolean {
  if (findLine(lines, line, !line.isBackorder)) return false
  return !line.isBackorder || line.stock >= line.quantity
}

export function deliveryUnits(lines: SaleLine[]): { normal: number; backorder: number } {
  let normal = 0
  let backorder = 0
  for (const l of lines) {
    if (l.isBackorder) backorder += l.quantity
    else normal += l.quantity
  }
  return { normal, backorder }
}

/** Pone los precios que informó la API (`TOTAL_CHANGED`). No toca cantidades ni descuentos. */
export function applyPrices(lines: SaleLine[], prices: { variantId: string | number; unitPrice: number }[]): SaleLine[] {
  return lines.map((l) => {
    const p = prices.find((x) => String(x.variantId) === String(l.variantId))
    return p ? { ...l, price: p.unitPrice } : l
  })
}

export const isOverStock = (l: SaleLine) => !l.isBackorder && l.quantity > l.stock

/** "Remera básica · M · Negro" (producto + variante si la tiene). */
export const lineName = (v: { productName: string; label: string }) => (v.label ? `${v.productName} · ${v.label}` : v.productName)
