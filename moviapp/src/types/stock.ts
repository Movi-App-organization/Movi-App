/** View-models de Ingreso y Egreso de stock. Ajustables cuando existan los endpoints. */

import type { PaymentMethod } from './sales'

export type VariantResult = {
  variantId: string | number
  productName: string
  /** "S · Blanco"; vacío si el producto tiene una sola variante. */
  label: string
  code: string
  stock: number
  /** Costo y precio de venta actuales. El costo solo le llega al admin. */
  cost?: number
  /** Último costo de compra, sin adicionales. Solo le llega al admin. */
  purchaseCost?: number
  price?: number
}

export type StockLine = VariantResult & {
  quantity: number
  /** Variante recién creada desde el ingreso. */
  isNew?: boolean
}

export type StockItemPayload = { variantId: string | number; quantity: number }

/**
 * Línea del ingreso: lo cargado va como texto, igual que en los demás campos de dinero.
 * `priceTouched`: el usuario eligió el precio; si no, se muestra el sugerido.
 */
export type StockInLine = StockLine & { newCost: string; newPrice: string; priceTouched?: boolean }
export type StockInItemPayload = StockItemPayload & { unitCost: number; price?: number }

/** Costo adicional de la compra (envío, embalaje). El monto va como texto mientras se edita. */
/** Pago que se carga junto con la compra. El monto va como texto mientras se edita. */
export type PayDraft = { method: PaymentMethod; amount: string }
export type PaymentPayload = { method: PaymentMethod; amount: number }

export type ExtraCost = { id: string; concept: string; amount: string; pay?: PayDraft }
export type ExtraCostPayload = { concept: string; amount: number; payment?: PaymentPayload }
export type StockInPayload = {
  items: StockInItemPayload[]
  extraCosts?: ExtraCostPayload[]
  supplierName?: string
  /** Pago de la mercadería. */
  payment?: PaymentPayload
}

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
