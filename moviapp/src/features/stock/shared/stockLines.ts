import type { StockShortage } from '../../../lib/apiErrors'
import type { StockLine, VariantResult } from '../../../types/stock'

export const MAX_QTY = 999_999

export const lineName = (l: Pick<VariantResult, 'productName' | 'label'>) =>
  l.label ? `${l.productName} · ${l.label}` : l.productName

export const sameVariant = (a: string | number, b: string | number) => String(a) === String(b)

/** Agrega la variante al principio; si ya estaba, suma 1 en lugar de duplicarla. */
export function addOrIncrement(lines: StockLine[], v: VariantResult): StockLine[] {
  const i = lines.findIndex((l) => sameVariant(l.variantId, v.variantId))
  if (i === -1) return [{ ...v, quantity: 1 }, ...lines]
  return lines.map((l, j) => (j === i ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + 1) } : l))
}

export const setQuantity = <T extends StockLine>(lines: T[], id: string | number, quantity: number): T[] =>
  lines.map((l) => (sameVariant(l.variantId, id) ? { ...l, quantity: Math.min(MAX_QTY, Math.max(1, quantity)) } : l))

export const removeLine = <T extends StockLine>(lines: T[], id: string | number): T[] =>
  lines.filter((l) => !sameVariant(l.variantId, id))

/**
 * Después de un 409 INSUFFICIENT_STOCK: corrige el disponible (`stock`) de las filas en conflicto con
 * lo que informó la API. No toca la cantidad pedida ni borra filas: la persona baja la cantidad.
 */
export function applyAvailable(lines: StockLine[], shortages: StockShortage[]): StockLine[] {
  return lines.map((l) => {
    const c = shortages.find((x) => sameVariant(x.variantId, l.variantId))
    return c ? { ...l, stock: c.available } : l
  })
}

export const totalUnits = (lines: StockLine[]) => lines.reduce((n, l) => n + l.quantity, 0)

/** Valida la forma de una línea leída de sessionStorage. */
export function parseLines(raw: unknown): StockLine[] | null {
  if (!Array.isArray(raw)) return null
  const out: StockLine[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') return null
    const o = r as Record<string, unknown>
    if (
      (typeof o.variantId !== 'string' && typeof o.variantId !== 'number') ||
      typeof o.productName !== 'string' ||
      typeof o.label !== 'string' ||
      typeof o.code !== 'string' ||
      typeof o.stock !== 'number' ||
      typeof o.quantity !== 'number' ||
      !Number.isInteger(o.quantity) ||
      o.quantity < 1
    )
      return null
    out.push({
      variantId: o.variantId,
      productName: o.productName,
      label: o.label,
      code: o.code,
      stock: o.stock,
      quantity: Math.min(MAX_QTY, o.quantity),
      isNew: o.isNew === true ? true : undefined,
    })
  }
  return out
}
