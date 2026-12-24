import type { ExtraCost, ExtraCostPayload } from '../../../types/stock'
import { newId, parsePrice } from '../../../utils/product-form'
import { parsePay, toPaymentPayload } from './purchasePay'

export const MAX_EXTRAS = 20
export const MAX_CONCEPT = 100

export const newExtra = (): ExtraCost => ({ id: newId(), concept: '', amount: '' })

/** Una fila sin concepto ni monto no cuenta: ni es error ni se manda. */
export const isFilled = (e: ExtraCost) => e.concept.trim() !== '' || e.amount.trim() !== ''

function amountError(text: string): string | undefined {
  if (!text.trim()) return 'Ingresá el monto.'
  const amount = parsePrice(text)
  if (amount === null) return 'Monto inválido: va en pesos enteros.'
  return amount === 0 ? 'Tiene que ser mayor a 0.' : undefined
}

export function extraErrors(e: ExtraCost): { concept?: string; amount?: string } {
  if (!isFilled(e)) return {}
  return { concept: e.concept.trim() ? undefined : 'Ingresá el concepto.', amount: amountError(e.amount) }
}

export function hasExtraError(e: ExtraCost): boolean {
  const errors = extraErrors(e)
  return Boolean(errors.concept || errors.amount)
}

export const extrasTotal = (extras: ExtraCost[]) => extras.reduce((sum, e) => sum + (parsePrice(e.amount) ?? 0), 0)

/** Suma de los adicionales ÷ unidades, ajustada una vez a $50. Igual que la API (utils/purchase-costs.js). */
export function extraPerUnit(extras: ExtraCost[], units: number): number {
  if (units === 0) return 0
  return Math.floor((2 * extrasTotal(extras) + 50 * units) / (100 * units)) * 50
}

export const toExtraPayload = (extras: ExtraCost[]): ExtraCostPayload[] =>
  extras.filter(isFilled).map((e) => {
    const payment = toPaymentPayload(e.pay)
    return { concept: e.concept.trim(), amount: parsePrice(e.amount) ?? 0, ...(payment ? { payment } : {}) }
  })

/** Un borrador de antes no tiene adicionales: arranca sin ninguno. */
export function parseExtras(raw: unknown): ExtraCost[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    const o = r as Record<string, unknown> | null
    if (!o || typeof o.id !== 'string' || typeof o.concept !== 'string' || typeof o.amount !== 'string') return []
    return [{ id: o.id, concept: o.concept, amount: o.amount, ...(o.pay ? { pay: parsePay(o.pay) } : {}) }]
  })
}
