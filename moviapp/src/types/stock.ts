/** View-models de Ingreso y Egreso de stock. Ajustables cuando existan los endpoints. */

export type VariantResult = {
  variantId: string | number
  productName: string
  /** "S · Blanco"; vacío si el producto tiene una sola variante. */
  label: string
  code: string
  stock: number
}

export type StockLine = VariantResult & {
  quantity: number
  /** Variante recién creada desde el ingreso. */
  isNew?: boolean
}

export type StockItemPayload = { variantId: string | number; quantity: number }

export type StockInPayload = { items: StockItemPayload[] }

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
