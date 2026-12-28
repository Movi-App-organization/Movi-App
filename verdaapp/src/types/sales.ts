import type { DeliveryStatus, PaymentStatus } from './dashboard'

/** View-models de Nueva venta. Montos en PESOS ENTEROS (sin centavos). Ajustables cuando exista la API. */

export type SaleVariant = {
  variantId: string | number
  productName: string
  /** "M · Negro"; vacío si el producto tiene una sola variante. */
  label: string
  code: string
  /** Lo que se puede vender ahora: stock menos lo encargado por otros clientes. */
  stock: number
  /** Unidades encargadas y sin entregar. */
  reserved?: number
  /** Precio unitario en pesos. */
  price: number
}

export type DiscountType = 'percent' | 'amount'
export type Discount = { type: DiscountType; value: number }

/** Una variante puede estar dos veces en el pedido: una fila normal y otra por encargo. */
export type SaleLine = SaleVariant & { quantity: number; discount: Discount; isBackorder?: boolean }

export type PaymentMethod = 'cash' | 'debit' | 'credit' | 'transfer'
export type PaymentRow = { id: string; method: PaymentMethod; amount: number }

export type { DeliveryStatus, PaymentStatus }

/** Lo que la pantalla arma; `services/sales-mappers.ts` lo convierte al formato de la API. */
export type CreateSalePayload = {
  lines: SaleLine[]
  general: Discount
  customer: { name: string; phone: string }
  deliveryStatus: DeliveryStatus
  payments: { method: PaymentMethod; amount: number }[]
}

export type SaleResult = {
  id: string | number
  /** "V-0249" */
  number: string
  createdAt: string
}

/** Foto de la venta al confirmarla (la pantalla de "Venta confirmada" la usa). */
export type SaleReceipt = {
  result: SaleResult
  customerName: string
  /** Etiqueta naranja si queda algo pendiente; null si quedó pagada y entregada. */
  pendingLabel: string | null
  lines: { name: string; quantity: number; total: number; isBackorder: boolean }[]
  paid: number
  total: number
}
