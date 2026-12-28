const units = (n: number) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`

export const DEACTIVATE_PRODUCT_TEXT =
  'El producto deja de aparecer en Productos, ventas y compras. Su historial se conserva.'

/** Por qué no se puede dar de baja el producto; `null` si se puede. */
export function productBlockMessage(totalStock: number): string | null {
  return totalStock > 0
    ? `Para dar de baja el producto, el stock tiene que estar en 0. Hoy tiene ${units(totalStock)}.`
    : null
}

export function variantStockMessage(stock: number): string {
  return `Para dar de baja la variante, el stock tiene que estar en 0. Hoy tiene ${units(stock)}.`
}

/** `stock`: el guardado. `others`: cuántas otras variantes quedarían activas. */
export function variantBlockMessage(stock: number, others: number): string | null {
  if (others === 0) return 'Es la última variante activa: usá "Dar de baja" del producto.'
  return stock > 0 ? variantStockMessage(stock) : null
}
