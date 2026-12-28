import type { UpdatedProduct, UpdateProductPayload } from '../../../types/product-form'
import type { ProductDetail, ProductVariant } from '../../../types/products'
import { lastHistoryId } from '../../../lib/saveFeedback'
import { formatMoney } from '../../../utils/format'
import { normalizeText, parsePrice, parseQty } from '../../../utils/product-form'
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
  return {
    product: {
      ...base.product,
      name: updated.product.name,
      category: updated.product.category,
      categoryId: updated.product.categoryId,
      totalStock: updated.product.totalStock,
      variantCount: updated.product.variants.length,
      attributes: updated.product.attributes,
      variants: updated.product.variants,
      inactiveVariants: updated.product.inactiveVariants,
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
      remove: false,
    })),
    added: [],
    reactivated: [],
    reason: '',
  }
}

export type VariantChange = { costChanged: boolean; priceChanged: boolean; stockChanged: boolean }

export type EditChanges = {
  name: boolean
  category: boolean
  variants: VariantChange[]
  added: number
  removed: number
  reactivated: number
  count: number
}

/** Compara el formulario contra el producto original: cada campo modificado es un cambio. */
export function diffChanges(product: ProductDetail, v: Partial<EditFormValues>): EditChanges {
  const variants: VariantChange[] = product.variants.map((orig, i) => {
    const cur = v.variants?.[i]
    if (cur?.remove) return { costChanged: false, priceChanged: false, stockChanged: false }
    return {
      costChanged: !cur || parsePrice(cur.cost ?? '') !== orig.cost,
      priceChanged: !cur || parsePrice(cur.price ?? '') !== orig.price,
      stockChanged: !cur || parseQty(cur.stock ?? '') !== orig.stock,
    }
  })
  const name = (v.name ?? '').trim() !== product.name
  const category = (v.categoryId ?? '') !== String(product.categoryId)
  const added = v.added?.length ?? 0
  const removed = v.variants?.filter((x) => x?.remove).length ?? 0
  const reactivated = v.reactivated?.length ?? 0
  const count =
    added +
    removed +
    reactivated +
    Number(name) +
    Number(category) +
    variants.reduce((n, x) => n + Number(x.costChanged) + Number(x.priceChanged) + Number(x.stockChanged), 0)
  return { name, category, variants, added, removed, reactivated, count }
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
    if (cur.remove) {
      payload.variants.push({ id: orig.id, active: false })
      return
    }
    const cost = parsePrice(cur.cost)
    const price = parsePrice(cur.price)
    const stock = parseQty(cur.stock)
    const change: UpdateProductPayload['variants'][number] = { id: orig.id }
    if (cost !== null && cost !== orig.cost) change.cost = cost
    if (price !== null && price !== orig.price) change.price = price
    if (stock !== null && stock !== orig.stock) change.stockAdjustment = stock - orig.stock
    if (change.cost !== undefined || change.price !== undefined || change.stockAdjustment !== undefined) payload.variants.push(change)
  })
  for (const id of values.reactivated) {
    const orig = product.inactiveVariants.find((x) => String(x.id) === id)
    if (orig) payload.variants.push({ id: orig.id, active: true })
  }
  if (values.added.length > 0) {
    payload.add = values.added.map((row) => ({
      values: Object.fromEntries(product.attributes.map((a, i) => [a.name, (row.values[i] ?? '').trim()])),
      cost: parsePrice(row.cost) ?? 0,
      price: parsePrice(row.price) ?? 0,
    }))
  }
  return payload
}

export type AdditionProblem =
  | { kind: 'exists' }
  | { kind: 'repeated' }
  | { kind: 'inactive'; variant: ProductVariant }

/** ¿La combinación de la fila nueva `index` ya existe? `null` si no, o si todavía está incompleta. */
export function additionProblem(
  product: ProductDetail,
  added: { values?: (string | undefined)[] }[],
  index: number,
  reactivated: string[],
): AdditionProblem | null {
  const key = (values: (string | undefined)[]) => values.map((x) => normalizeText(x ?? '')).join('\u0000')
  const typed = product.attributes.map((_, i) => added[index]?.values?.[i] ?? '')
  if (typed.some((x) => !x.trim())) return null
  const wanted = key(typed)
  const same = (v: ProductVariant) => key(product.attributes.map((a) => v.values[a.name])) === wanted

  if (product.variants.some(same)) return { kind: 'exists' }
  const inactive = product.inactiveVariants.find(same)
  if (inactive) return reactivated.includes(String(inactive.id)) ? { kind: 'exists' } : { kind: 'inactive', variant: inactive }
  const earlier = added.slice(0, index).some((row) => key(product.attributes.map((_, i) => row.values?.[i])) === wanted)
  return earlier ? { kind: 'repeated' } : null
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
  const count = (n: number, one: string, many: string) => {
    if (n > 0) lines.push(`${n} ${n === 1 ? one : many}`)
  }
  count(c.added, 'variante nueva', 'variantes nuevas')
  count(c.removed, 'variante dada de baja', 'variantes dadas de baja')
  count(c.reactivated, 'variante reactivada', 'variantes reactivadas')
  const stocked = c.variants.filter((x) => x.stockChanged).length
  if (stocked > 0) lines.push(`${stocked} ${stocked === 1 ? 'cantidad modificada' : 'cantidades modificadas'}`)
  return lines
}
