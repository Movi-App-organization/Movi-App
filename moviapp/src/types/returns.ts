import type { DeliveryStatus, PaymentMethod, PaymentStatus } from './sales'

/** View-models de Devolución / cambio. Montos en PESOS ENTEROS. Ajustables cuando exista la API. */

export type SaleSummary = {
  id: string | number
  /** "V-0247" */
  number: string
  customerName: string
  createdAt: string
  /** Suma de las cantidades vendidas. */
  units: number
  status: 'active' | 'voided'
  paymentStatus: PaymentStatus
  deliveryStatus: DeliveryStatus
  /** Nada entregado y todo por encargo. */
  isBackorder?: boolean
  /** Saldo que falta cobrar. */
  balance: number
  total: number
}

export type SaleLineDetail = {
  variantId: string | number
  productName: string
  label: string
  code: string
  /** Cantidad vendida. */
  quantity: number
  /** Cantidad ya devuelta en devoluciones anteriores. */
  returned: number
  /** Suma de los lineTotal de las capas. */
  lineTotal: number
  /**
   * Una capa por línea de la venta, en orden. Una variante puede tener varias (un cambio por la misma
   * variante parte la línea por precio). Las unidades se devuelven en este orden.
   */
  layers: SaleLayer[]
}

export type SaleLayer = {
  quantity: number
  /** Precio de lista por unidad, antes de cualquier descuento. */
  unitPrice: number
  /** Total de la capa con su descuento por ítem ya aplicado. */
  lineTotal: number
}

export type SaleDetail = SaleSummary & {
  /** Suma de los lineTotal (descuentos por ítem aplicados): base del descuento general. */
  subtotal: number
  lines: SaleLineDetail[]
}

export const RETURN_REASONS = ['Talle incorrecto', 'Falla de fábrica', 'No le gustó', 'Otro'] as const
export type ReturnReason = (typeof RETURN_REASONS)[number]

export type CreateReturnPayload = {
  saleId: string | number
  items: { variantId: string | number; quantity: number; damaged: boolean }[]
  /** Motivo + (detalle ? " · " + detalle : ""), de 3 a 255 caracteres. */
  reason: string
  resolution: 'refund' | 'exchange'
  refundMethod?: PaymentMethod
  exchange?: {
    items: { variantId: string | number; quantity: number }[]
    payments: { method: PaymentMethod; amount: number }[]
    applyOriginalDiscount: boolean
  }
}

export type ReturnResult = {
  id: string | number
  /** "D-0001" */
  number: string
  createdAt: string
  /** "V-0251", si fue un cambio. */
  replacementSaleNumber?: string
  /** Montos finales calculados por el servidor (mandan sobre la previsualización). */
  /** Crédito por lo devuelto. */
  credit?: number
  replacementNet?: number
  /** A cobrar por la diferencia (= total de la venta de reemplazo). */
  charged?: number
  /** Lo realmente cobrado en el momento (puede ser menos que `charged`). */
  collected?: number
  refunded?: number
}
