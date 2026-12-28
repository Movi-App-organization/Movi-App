import type { MovementType } from './dashboard'

/** View-models de la Papelera. Montos en PESOS ENTEROS. Ajustables cuando exista la API. */

export type TrashTypeFilter = 'all' | 'sale' | 'stock_in' | 'stock_out' | 'return' | 'product'

export type TrashFilters = { q: string; type: TrashTypeFilter }

export type ListVoidedParams = TrashFilters & { page: number }

export type VoidedMovement = {
  id: string | number
  /** "V-0236" */
  ref: string
  type: MovementType
  /** Solo ediciones: false = baja, true = reactivación. */
  productActive?: boolean
  detail: string
  /** Importe original (null si no aplica). */
  amount: number | null
  /** Unidades originales (ingresos y egresos). */
  units: number | null
  /** Fecha y usuario del movimiento original. */
  createdAt: string
  userName: string
  voidReason: string
  voidedBy: string
  voidedAt: string
  /** Cambios de stock que se aplican al recuperar: negativo descuenta, positivo suma. */
  stockDelta: { name: string; delta: number }[]
}

export type VoidedPage = {
  items: VoidedMovement[]
  page: number
  /** Total que cumple los filtros. */
  total: number
}

/** Un producto sin stock suficiente para recuperar el movimiento. */
export type { StockShortage } from '../lib/apiErrors'
