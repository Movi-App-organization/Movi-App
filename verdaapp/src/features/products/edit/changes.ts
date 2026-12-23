import type { UpdatedProduct, UpdateProductPayload } from '../../../types/product-form'
import type { ProductDetail } from '../../../types/products'
import { lastHistoryId } from '../../../lib/saveFeedback'
import { formatMoney } from '../../../utils/format'
import { parsePrice, parseQty } from '../../../utils/product-form'
import type { EditFormValues } from './editSchema'

/**
 * El producto tal como estaba cuando se ABRIÓ el formulario. Todo lo que se compara o se manda sale de
 * acá, nunca del producto "vivo": un refresco de fondo (volver a la ventana, otra pantalla) no puede
 * cambiar la diferencia de stock ni lo que el usuario escribió.
 */
export type EditBase = {
  product: ProductDetail
  /** Último movimiento del producto que se conocía al abrir: sirve para reconocer un guardado propio. */
  lastHistoryId: number | null
}

export function openBase(product: ProductDetail): EditBase {
  return { product, lastHistoryId: lastHistoryId(product.history) }
}

/** Después de guardar: el nuevo punto de partida es lo que la API dejó guardado. */
export function rebase(base: EditBase, updated: UpdatedProduct): EditBase {
  const byId = new Map(updated.product.variants.map((v) => [String(v.id), v]))
  return {
    product: {
      ...base.product,
      name: updated.product.name,
      category: updated.product.category,
      categoryId: updated.product.categoryId,
      variants: base.product.variants.map((v) => {
        const next = byId.get(String(v.id))
        return next ? { ...v, price: next.price, cost: next.cost, stock: next.stock } : v
      }),
    },
    lastHistoryId: updated.movementId !== undefined ? Number(updated.movementId) : base.lastHistoryId,
  }
}

export function initialValues(base: EditBase): EditFormValues {
  const { product } = base
  return {
    name: product.name,
    categoryId: String(product.categoryId),
    variants: product.variants.map((v) => ({
      id: String(v.id),
      cost: v.cost === undefined ? '' : formatMoney(v.cost),
      price: formatMoney(v.price),
      stock: String(v.stock),
    })),
    reason: '',
  }
}

export type VariantChange = { costChanged: boolean; priceChanged: boolean; stockChanged: boolean }

export type EditChanges = {
  name: boolean
  category: boolean
  variants: VariantChange[]
  count: number
}

/** Compara el formulario contra el producto original: cada campo modificado es un cambio. */
export function diffChanges(product: ProductDetail, v: Partial<EditFormValues>): EditChanges {
  const variants: VariantChange[] = product.variants.map((orig, i) => {
    const cur = v.variants?.[i]
    return {
      costChanged: !cur || parsePrice(cur.cost ?? '') !== orig.cost,
      priceChanged: !cur || parsePrice(cur.price ?? '') !== orig.price,
      stockChanged: !cur || parseQty(cur.stock ?? '') !== orig.stock,
    }
  })
  const name = (v.name ?? '').trim() !== product.name
  const category = (v.categoryId ?? '') !== String(product.categoryId)
  const count =
    Number(name) +
    Number(category) +
    variants.reduce((n, x) => n + Number(x.costChanged) + Number(x.priceChanged) + Number(x.stockChanged), 0)
  return { name, category, variants, count }
}

/**
 * Lo que se manda a la API: solo lo que cambió, y el stock como diferencia contra el valor al abrir
 * (cargado menos original), nunca como valor final.
 */
export function buildUpdatePayload(product: ProductDetail, values: EditFormValues): UpdateProductPayload {
  const payload: UpdateProductPayload = { reason: values.reason.trim(), variants: [] }
  if (values.name.trim() !== product.name) payload.name = values.name.trim()
  if (values.categoryId !== String(product.categoryId)) payload.categoryId = values.categoryId

  product.variants.forEach((orig, i) => {
    const cur = values.variants[i]
    if (!cur) return
    const cost = parsePrice(cur.cost)
    const price = parsePrice(cur.price)
    const stock = parseQty(cur.stock)
    const change: UpdateProductPayload['variants'][number] = { id: orig.id }
    if (cost !== null && cost !== orig.cost) change.cost = cost
    if (price !== null && price !== orig.price) change.price = price
    if (stock !== null && stock !== orig.stock) change.stockAdjustment = stock - orig.stock
    if (change.cost !== undefined || change.price !== undefined || change.stockAdjustment !== undefined) payload.variants.push(change)
  })
  return payload
}

export function changesText(n: number) {
  return n === 0 ? 'Sin cambios' : `${n} ${n === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}`
}

/** Resumen para la hoja de mobile: "4 precios modificados: $ 12.500 → $ 13.200". */
export function summarizeChanges(product: ProductDetail, c: EditChanges, v: Partial<EditFormValues>): string[] {
  const lines: string[] = []
  if (c.name) lines.push('Nombre modificado')
  if (c.category) lines.push('Categoría modificada')
  /** "4 precios modificados", y el antes → después si todas cambiaron igual. */
  const money = (field: 'cost' | 'price', changed: boolean[], one: string, many: string) => {
    const idx = changed.flatMap((x, i) => (x ? [i] : []))
    if (idx.length === 0) return
    const typed = (i: number) => parsePrice(v.variants?.[i]?.[field] ?? '')
    const pairs = new Set(idx.map((i) => `${product.variants[i][field]}→${typed(i)}`))
    let line = `${idx.length} ${idx.length === 1 ? one : many}`
    const from = product.variants[idx[0]][field]
    const to = typed(idx[0])
    if (pairs.size === 1 && from !== undefined && to !== null) line += `: ${formatMoney(from)} → ${formatMoney(to)}`
    lines.push(line)
  }
  money('cost', c.variants.map((x) => x.costChanged), 'costo modificado', 'costos modificados')
  money('price', c.variants.map((x) => x.priceChanged), 'precio modificado', 'precios modificados')
  const stocked = c.variants.filter((x) => x.stockChanged).length
  if (stocked > 0) lines.push(`${stocked} ${stocked === 1 ? 'cantidad modificada' : 'cantidades modificadas'}`)
  return lines
}
