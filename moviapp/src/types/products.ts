/** View-models de Productos. Ajustables cuando existan los endpoints. */
import type { MovementStatus, MovementType } from './dashboard'

export type StockStatus = 'ok' | 'low' | 'out'

export type ProductFilters = {
  /** Código o referencia */
  q: string
  /** null = todas */
  category: string | null
  /** null = todos */
  stock: 'bajo' | 'agotado' | null
}

export type ProductListItem = {
  id: number | string
  name: string
  baseCode: string
  category: string
  variantCount: number
  attributeSummary: string[]
  price: number
  totalStock: number
  stockStatus: StockStatus
}

export type ProductList = {
  categories: string[]
  /** Totales del negocio, sin filtrar. */
  totals: { products: number; variants: number; units: number }
  items: ProductListItem[]
}

export type ProductAttribute = { name: string; values: string[] }

export type ProductVariant = {
  id: number | string
  code: string
  values: Record<string, string>
  price: number
  stock: number
}

export type ProductHistoryEntry = {
  id: number | string
  ref: string
  type: MovementType
  status: MovementStatus
  detail: string
  userName: string
  createdAt: string
}

export type ProductDetail = {
  id: number | string
  name: string
  baseCode: string
  category: string
  /** Si la API lo manda, evita buscar la categoría por nombre al editar. */
  categoryId?: number | string
  createdAt: string
  totalStock: number
  variantCount: number
  price: number
  soldThisMonth: number
  attributes: ProductAttribute[]
  variants: ProductVariant[]
  history: ProductHistoryEntry[]
}
