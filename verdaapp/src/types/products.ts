/** View-models de Productos. Montos en PESOS ENTEROS (sin centavos). */
import type { MovementStatus, MovementType } from './dashboard'

/** Un producto está "sin stock" cuando todas sus variantes activas tienen 0. No hay "stock bajo". */
export type StockStatus = 'ok' | 'out'

export type ProductFilters = {
  /** Nombre, valor de atributo, código o id */
  q: string
  /** Id de la categoría; null = todas */
  categoryId: string | null
  /** null = todos · 'low' = en o bajo el umbral · 'inactive' = dados de baja (solo admin). */
  stock: 'out' | 'low' | 'inactive' | null
}

export type ProductListItem = {
  id: number | string
  name: string
  category: string
  variantCount: number
  /** "Talle (4)": un texto por atributo, con la cantidad de valores. */
  attributeSummary: string[]
  /** Precio más bajo de las variantes. Si `maxPrice` es mayor, se muestra "desde". */
  price: number
  maxPrice: number
  totalStock: number
  stockStatus: StockStatus
  /** Variantes activas en 0. */
  outOfStockCount: number
  /** Solo con stock=low: las variantes en falta, la de menor stock primero. */
  shortageVariants?: ShortageVariant[]
}

export type ShortageVariant = { variantId: number; label: string; stock: number }

export type ProductTotals = { products: number; variants: number; units: number }

/** Una página del listado. `totals` es del negocio entero, sin filtrar (solo productos activos). */
export type ProductsPage = {
  items: ProductListItem[]
  /** Productos que cumplen los filtros, en todas las páginas. */
  total: number
  page: number
  limit: number
  totals: ProductTotals
  /** Solo con stock=low: variantes en falta (`total` cuenta productos). */
  shortageCount?: number
}

export type ProductAttribute = { name: string; values: string[] }

export type ProductVariant = {
  id: number | string
  code: string
  values: Record<string, string>
  price: number
  /** Solo le llega al admin. */
  cost?: number
  stock: number
}

export type ProductHistoryEntry = {
  id: number | string
  ref: string
  type: MovementType
  status: MovementStatus
  productActive?: boolean
  /** Texto de la fila, armado en el front a partir de los cambios y las unidades. */
  detail: string
  userId: number | string
  userName: string
  reason: string | null
  /** Unidades con signo que movió este movimiento en el producto. */
  units: number
  createdAt: string
}

export type ProductDetail = {
  /** Es también el código del producto (solo lectura). */
  id: number | string
  name: string
  active: boolean
  /** El alta está anulada: no se reactiva, se recupera desde Papelera. */
  creationVoided: boolean
  category: string
  categoryId: number | string
  createdAt: string
  totalStock: number
  variantCount: number
  /** Precio más bajo; ver `maxPrice`. */
  price: number
  maxPrice: number
  soldThisMonth: number
  attributes: ProductAttribute[]
  /** Solo variantes activas. */
  variants: ProductVariant[]
  /** Dadas de baja: para no repetir combinaciones y poder reactivarlas al editar. */
  inactiveVariants: ProductVariant[]
  history: ProductHistoryEntry[]
}
