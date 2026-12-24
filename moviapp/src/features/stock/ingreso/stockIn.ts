import type { StockInLine, StockInPayload, VariantResult } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { parsePrice } from '../../../utils/product-form'
import { MAX_QTY, parseLines, sameVariant } from '../shared/stockLines'

/** 1: productos y costos. 2: precios de venta. */
export type InStep = 1 | 2
export type InDraft = { items: StockInLine[]; step: InStep }

export const EMPTY_IN: InDraft = { items: [], step: 1 }
export const isInEmpty = (d: InDraft) => d.items.length === 0

const asText = (n: number | undefined) => (n === undefined ? '' : formatMoney(n))

/** Línea nueva: costo y precio arrancan con los actuales del producto. */
export const toInLine = (v: VariantResult, isNew?: boolean): StockInLine => ({
  ...v,
  quantity: 1,
  isNew,
  newCost: asText(v.cost),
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
  patch: Partial<Pick<StockInLine, 'newCost' | 'newPrice'>>,
): StockInLine[] => lines.map((l) => (sameVariant(l.variantId, id) ? { ...l, ...patch } : l))

export function costError(l: StockInLine): string | undefined {
  if (!l.newCost.trim()) return 'Ingresá el costo.'
  return parsePrice(l.newCost) === null ? 'Costo inválido: va en pesos enteros.' : undefined
}

export function priceError(l: StockInLine): string | undefined {
  if (!l.newPrice.trim()) return 'Ingresá el precio.'
  return parsePrice(l.newPrice) === null ? 'Precio inválido: va en pesos enteros.' : undefined
}

export const lineCost = (l: StockInLine) => (parsePrice(l.newCost) ?? 0) * l.quantity
export const totalCost = (lines: StockInLine[]) => lines.reduce((sum, l) => sum + lineCost(l), 0)

/** El costo va siempre. El precio, solo si cambió: así no pisa uno que otro usuario haya editado mientras tanto. */
export function buildStockInPayload(lines: StockInLine[]): StockInPayload {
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
  }
}

/** Un borrador de antes de los costos conserva sus líneas: el costo se completa después (fillCurrent). */
export function parseInDraft(raw: unknown): InDraft | null {
  const o = raw as { items?: unknown; step?: unknown } | null
  const base = parseLines(o?.items)
  if (!base) return null
  const source = o?.items as Record<string, unknown>[]
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined)
  const items = base.map((l, i): StockInLine => {
    const { cost, price, newCost, newPrice } = source[i]
    return {
      ...l,
      cost: num(cost),
      price: num(price),
      newCost: typeof newCost === 'string' ? newCost : asText(num(cost)),
      newPrice: typeof newPrice === 'string' ? newPrice : asText(num(price)),
    }
  })
  const ready = items.length > 0 && items.every((l) => !costError(l))
  return { items, step: o?.step === 2 && ready ? 2 : 1 }
}

/** Completa el costo y el precio actuales de las líneas que no los tienen, sin pisar lo que ya se escribió. */
export function fillCurrent(lines: StockInLine[], found: VariantResult[]): StockInLine[] {
  return lines.map((l) => {
    if (l.cost !== undefined) return l
    const v = found.find((x) => sameVariant(x.variantId, l.variantId))
    if (!v) return l
    return { ...l, cost: v.cost, price: v.price, newCost: l.newCost || asText(v.cost), newPrice: l.newPrice || asText(v.price) }
  })
}
