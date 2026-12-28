import type { HiddenStock, StockNotZero } from '../../lib/apiErrors'

const units = (n: number) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`

export const DEACTIVATE_PRODUCT_TEXT =
  'El producto deja de aparecer en Productos, ventas y compras. Su historial se conserva.'

/**
 * Por qué no se puede dar de baja el producto; `null` si se puede.
 * `totalStock` incluye el de las variantes dadas de baja (`hidden`), que no se ve en pantalla.
 */
export function productBlockMessage(totalStock: number, hidden: HiddenStock[] = []): string | null {
  if (totalStock <= 0) return null
  const where = hidden
    .filter((v) => v.stock > 0)
    .map((v) => ` La variante dada de baja ${v.name} tiene ${v.stock}: reactivala desde Editar producto.`)
    .join('')
  return `Para dar de baja el producto, el stock tiene que estar en 0. Hoy tiene ${units(totalStock)}.${where}`
}

/** Las variantes dadas de baja con stock, con su nombre completo, y el stock total del producto. */
export function deactivationStock(product: {
  name: string
  totalStock: number
  inactiveVariants: { values: Record<string, string>; stock: number }[]
}): { total: number; hidden: HiddenStock[] } {
  const hidden = product.inactiveVariants
    .filter((v) => v.stock > 0)
    .map((v) => ({ name: [product.name, ...Object.values(v.values)].join(' · '), stock: v.stock }))
  return { total: product.totalStock + hidden.reduce((sum, v) => sum + v.stock, 0), hidden }
}

export function variantStockMessage(stock: number): string {
  return `Para dar de baja la variante, el stock tiene que estar en 0. Hoy tiene ${units(stock)}.`
}

/** `stock`: el guardado. `others`: cuántas otras variantes quedarían activas. */
export function variantBlockMessage(stock: number, others: number): string | null {
  if (others === 0) return 'Es la última variante activa: usá "Dar de baja" del producto.'
  return stock > 0 ? variantStockMessage(stock) : null
}

/** El mismo aviso de stock, a partir de lo que rechazó la API; `null` si no hay nada. */
export function stockNotZeroMessage(items: StockNotZero[]): string | null {
  const first = items[0]
  if (!first) return null
  return first.variantId === null ? productBlockMessage(first.stock, first.inactiveVariants) : variantStockMessage(first.stock)
}
