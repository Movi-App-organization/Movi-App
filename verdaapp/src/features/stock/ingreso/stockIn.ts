import type { ExtraCost, PayDraft, StockInLine, StockInPayload, VariantResult } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { parsePrice } from '../../../utils/product-form'
import { suggestedPrice } from '../../../utils/suggested-price'
import { MAX_QTY, parseLines, sameVariant } from '../shared/stockLines'
import { hasExtraError, isFilled, parseExtras, toExtraPayload } from './extras'
import { EMPTY_PAY, parsePay, toPaymentPayload } from './purchasePay'

/** 1: productos y costos. 2: precios y pagos. */
export type InStep = 1 | 2
export type InDraft = { items: StockInLine[]; extras: ExtraCost[]; supplier: string; goodsPay: PayDraft; step: InStep }

export const EMPTY_IN: InDraft = { items: [], extras: [], supplier: '', goodsPay: EMPTY_PAY, step: 1 }
export const isInEmpty = (d: InDraft) => d.items.length === 0 && !d.extras.some(isFilled) && !d.supplier.trim()

const asText = (n: number | undefined) => (n === undefined ? '' : formatMoney(n))

/** `cost` es el costo final y ya puede incluir un envío: usarlo para precargar lo sumaría dos veces. */
const lastPurchaseCost = (v: VariantResult) => asText(v.purchaseCost ?? v.cost)

/** Línea nueva: costo y precio arrancan con los actuales del producto. */
export const toInLine = (v: VariantResult, isNew?: boolean): StockInLine => ({
  ...v,
  quantity: 1,
  isNew,
  newCost: lastPurchaseCost(v),
  newPrice: asText(v.price),
})

export function addInLine(lines: StockInLine[], v: VariantResult): StockInLine[] {
  if (!lines.some((l) => sameVariant(l.variantId, v.variantId))) return [toInLine(v), ...lines]
  return lines.map((l) =>
    sameVariant(l.variantId, v.variantId) ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + 1) } : l,
  )
}

export const patchInLine = (
  lines: StockInLine[],
  id: string | number,
  patch: Partial<Pick<StockInLine, 'newCost' | 'newPrice' | 'priceTouched'>>,
): StockInLine[] =>
  lines.map((l) =>
    sameVariant(l.variantId, id)
      ? { ...l, ...(patch.newPrice !== undefined ? { priceTouched: true } : {}), ...patch }
      : l,
  )

export function costError(l: StockInLine): string | undefined {
  if (!l.newCost.trim()) return 'Ingresá el costo.'
  return parsePrice(l.newCost) === null ? 'Costo inválido: va en pesos enteros.' : undefined
}

export function priceError(l: StockInLine): string | undefined {
  if (!l.newPrice.trim()) return 'Ingresá el precio.'
  return parsePrice(l.newPrice) === null ? 'Precio inválido: va en pesos enteros.' : undefined
}

export const lineCost = (l: StockInLine) => (parsePrice(l.newCost) ?? 0) * l.quantity
/** Costo de una unidad con su parte de los adicionales: el que queda en el producto. */
export const finalCost = (l: StockInLine, perUnit: number) => (parsePrice(l.newCost) ?? 0) + perUnit
/** El costo final de la línea es distinto del costo actual del producto. */
export const costChanged = (l: StockInLine, perUnit: number) =>
  l.cost !== undefined && parsePrice(l.newCost) !== null && finalCost(l, perUnit) !== l.cost

export const lineSuggestion = (l: StockInLine, perUnit: number, markup: number): number | null =>
  costChanged(l, perUnit) ? suggestedPrice(finalCost(l, perUnit), markup) : null

/** El precio que se ve y se manda: el elegido por el usuario; si no eligió, el sugerido o el actual. */
export const withSuggested = (lines: StockInLine[], perUnit: number, markup: number): StockInLine[] =>
  lines.map((l) => {
    if (l.priceTouched) return l
    const price = lineSuggestion(l, perUnit, markup) ?? l.price
    return price === undefined ? l : { ...l, newPrice: asText(price) }
  })
/** Mercadería: solo la compra, sin adicionales. */
export const totalCost = (lines: StockInLine[]) => lines.reduce((sum, l) => sum + lineCost(l), 0)

/** El costo va siempre. El precio, solo si cambió: así no pisa uno que otro usuario haya editado mientras tanto. */
export function buildStockInPayload(
  lines: StockInLine[],
  extras: ExtraCost[] = [],
  { supplier, goodsPay }: Pick<InDraft, 'supplier' | 'goodsPay'> = EMPTY_IN,
): StockInPayload {
  const extraCosts = toExtraPayload(extras)
  // Con mercadería en $0 no hay nada que pagar, aunque haya quedado un monto escrito.
  const payment = totalCost(lines) > 0 ? toPaymentPayload(goodsPay) : undefined
  return {
    items: lines.map((l) => {
      const price = parsePrice(l.newPrice)
      return {
        variantId: l.variantId,
        quantity: l.quantity,
        unitCost: parsePrice(l.newCost) ?? 0,
        ...(price !== null && price !== l.price ? { price } : {}),
      }
    }),
    ...(extraCosts.length > 0 ? { extraCosts } : {}),
    ...(supplier.trim() ? { supplierName: supplier.trim() } : {}),
    ...(payment ? { payment } : {}),
  }
}

/** Un borrador de antes de los costos conserva sus líneas: el costo se completa después (fillCurrent). */
export function parseInDraft(raw: unknown): InDraft | null {
  const o = raw as { items?: unknown; extras?: unknown; supplier?: unknown; goodsPay?: unknown; step?: unknown } | null
  const base = parseLines(o?.items)
  if (!base) return null
  const source = o?.items as Record<string, unknown>[]
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined)
  const items = base.map((l, i): StockInLine => {
    const { cost, price, newCost, newPrice, priceTouched } = source[i]
    // Borrador anterior al sugerido: un precio distinto del actual lo escribió el usuario.
    const touched =
      typeof priceTouched === 'boolean' ? priceTouched : typeof newPrice === 'string' && newPrice !== asText(num(price))
    return {
      ...l,
      cost: num(cost),
      price: num(price),
      newCost: typeof newCost === 'string' ? newCost : asText(num(cost)),
      newPrice: typeof newPrice === 'string' ? newPrice : asText(num(price)),
      priceTouched: touched,
    }
  })
  const extras = parseExtras(o?.extras)
  const ready = items.length > 0 && items.every((l) => !costError(l)) && !extras.some(hasExtraError)
  return {
    items,
    extras,
    supplier: typeof o?.supplier === 'string' ? o.supplier : '',
    goodsPay: parsePay(o?.goodsPay),
    step: o?.step === 2 && ready ? 2 : 1,
  }
}

/** Completa el costo y el precio actuales de las líneas que no los tienen, sin pisar lo que ya se escribió. */
export function fillCurrent(lines: StockInLine[], found: VariantResult[]): StockInLine[] {
  return lines.map((l) => {
    if (l.cost !== undefined) return l
    const v = found.find((x) => sameVariant(x.variantId, l.variantId))
    if (!v) return l
    return { ...l, cost: v.cost, price: v.price, newCost: l.newCost || lastPurchaseCost(v), newPrice: l.newPrice || asText(v.price) }
  })
}
