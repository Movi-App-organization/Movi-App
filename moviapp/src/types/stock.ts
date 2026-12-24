/** View-models de Ingreso y Egreso de stock. Ajustables cuando existan los endpoints. */

export type VariantResult = {
  variantId: string | number
  productName: string
  /** "S · Blanco"; vacío si el producto tiene una sola variante. */
  label: string
  code: string
  stock: number
  /** Costo y precio de venta actuales. El costo solo le llega al admin. */
  cost?: number
  price?: number
}

export type StockLine = VariantResult & {
  quantity: number
  /** Variante recién creada desde el ingreso. */
  isNew?: boolean
}

export type StockItemPayload = { variantId: string | number; quantity: number }

/** Línea del ingreso: lo cargado va como texto, igual que en los demás campos de dinero. */
export type StockInLine = StockLine & { newCost: string; newPrice: string }
export type StockInItemPayload = StockItemPayload & { unitCost: number; price?: number }

export type StockInPayload = { items: StockInItemPayload[] }

export type StockOutPayload = {
  /** Motivo + (detalle ? " · " + detalle : ""). Máximo 255 caracteres. */
  reason: string
  items: StockItemPayload[]
}

export type StockMovementResult = {
  id: string | number
  /** "I-0058" o "E-0013" */
  ref: string
  createdAt: string
  units: number
}
