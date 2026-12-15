import type { ProductDetail } from '../../../types/products'
import { formatMoney } from '../../../utils/format'
import { parsePrice, parseQty } from '../../../utils/product-form'
import type { EditFormValues } from './editSchema'

export function initialValues(product: ProductDetail, categoryId: string): EditFormValues {
  return {
    name: product.name,
    categoryId,
    baseCode: product.baseCode,
    variants: product.variants.map((v) => ({ id: String(v.id), price: formatMoney(v.price), stock: String(v.stock) })),
    reason: '',
  }
}

export type VariantChange = { priceChanged: boolean; stockChanged: boolean }

export type EditChanges = {
  name: boolean
  category: boolean
  baseCode: boolean
  variants: VariantChange[]
  count: number
}

/** Compara el formulario contra el producto original: cada campo modificado es un cambio. */
export function diffChanges(product: ProductDetail, categoryId: string, v: Partial<EditFormValues>): EditChanges {
  const variants: VariantChange[] = product.variants.map((orig, i) => {
    const cur = v.variants?.[i]
    return {
      priceChanged: !cur || parsePrice(cur.price ?? '') !== orig.price,
      stockChanged: !cur || parseQty(cur.stock ?? '') !== orig.stock,
    }
  })
  const name = (v.name ?? '').trim() !== product.name
  const category = (v.categoryId ?? '') !== categoryId
  const baseCode = (v.baseCode ?? '').trim() !== product.baseCode
  const count =
    Number(name) +
    Number(category) +
    Number(baseCode) +
    variants.reduce((n, x) => n + Number(x.priceChanged) + Number(x.stockChanged), 0)
  return { name, category, baseCode, variants, count }
}

export function changesText(n: number) {
  return n === 0 ? 'Sin cambios' : `${n} ${n === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}`
}

/** Resumen para la hoja de mobile: "4 precios modificados: $ 12.500 → $ 13.200". */
export function summarizeChanges(product: ProductDetail, c: EditChanges, v: Partial<EditFormValues>): string[] {
  const lines: string[] = []
  if (c.name) lines.push('Nombre modificado')
  if (c.category) lines.push('Categoría modificada')
  if (c.baseCode) lines.push('Código base modificado')
  const priced = c.variants.flatMap((x, i) => (x.priceChanged ? [i] : []))
  if (priced.length > 0) {
    const pairs = new Set(priced.map((i) => `${product.variants[i].price}→${parsePrice(v.variants?.[i]?.price ?? '')}`))
    const noun = priced.length === 1 ? 'precio modificado' : 'precios modificados'
    let line = `${priced.length} ${noun}`
    if (pairs.size === 1) {
      const to = parsePrice(v.variants?.[priced[0]]?.price ?? '')
      if (to !== null) line += `: ${formatMoney(product.variants[priced[0]].price)} → ${formatMoney(to)}`
    }
    lines.push(line)
  }
  const stocked = c.variants.filter((x) => x.stockChanged).length
  if (stocked > 0) lines.push(`${stocked} ${stocked === 1 ? 'cantidad modificada' : 'cantidades modificadas'}`)
  return lines
}
