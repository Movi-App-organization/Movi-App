import type { Role } from '../auth/types'
import type { DeliveryStatus, MovementStatus, PaymentStatus } from './dashboard'
import type { PaymentMethod } from './sales'

/** View-models del Detalle de movimiento. Montos en PESOS ENTEROS. Ajustables cuando exista la API. */

export type EntityRef = { id: string | number; ref: string }

export type TimelineEntry = {
  id: string
  /** "created" toma el color del tipo; el resto tiene color propio. */
  kind: 'created' | 'payment' | 'purchase_payment' | 'delivered' | 'voided' | 'restored'
  /** "Creada, cobrada y entregada", "Cobro registrado · $ 5.000", "Anulado · «motivo»"… */
  title: string
  userName: string
  /** ISO 8601 */
  at: string
}

export type VoidInfo = { reason: string; userName: string; at: string }

type Base = {
  id: string | number
  /** "V-0249" */
  ref: string
  /** Solo ediciones: false = baja, true = reactivación. */
  productActive?: boolean
  status: MovementStatus
  createdAt: string
  userName: string
  /** null si el usuario ya no pertenece al negocio. */
  userRole: Role | null
  timeline: TimelineEntry[]
  /** Solo si status = 'voided'. */
  voidInfo: VoidInfo | null
}

export type SaleLineView = {
  name: string
  code: string
  quantity: number
  unitPrice: number
  /** Descuento del ítem en pesos (0 si no tiene). */
  discountAmount: number
  /** Porcentaje, si el descuento se cargó como porcentaje. */
  discountPercent: number | null
  total: number
  /** Id de la línea en la API: con él se elige qué entregar. */
  itemId?: number
  variantId?: number
  isBackorder?: boolean
  isDelivered?: boolean
  /** Stock físico actual de la variante. */
  stock?: number
}

export type SalePaymentView = { id: string | number; method: PaymentMethod; amount: number; at: string; userName: string }

export type PurchasePaymentView = SalePaymentView & { voided: boolean }
export type PurchaseConceptView = {
  /** null = mercadería. */
  extraCostId: number | null
  name: string
  amount: number
  paid: number
  balance: number
  status: PaymentStatus
  payments: PurchasePaymentView[]
}
export type PurchaseView = { supplierName: string | null; total: number; paid: number; balance: number; concepts: PurchaseConceptView[] }

export type SaleMovement = Base & {
  type: 'sale'
  customerName: string
  customerPhone: string | null
  lines: SaleLineView[]
  /** Suma de cantidad × precio, sin descuentos. */
  subtotal: number
  itemDiscounts: number
  generalDiscount: number
  total: number
  payments: SalePaymentView[]
  paymentStatus: PaymentStatus
  deliveryStatus: DeliveryStatus
  /** Nada entregado y todo por encargo. */
  isBackorder?: boolean
  /** ISO 8601, si ya se entregó. */
  deliveredAt: string | null
  /** Saldo que falta cobrar. */
  balance: number
  /** Unidades que salieron del stock. */
  unitsAffected: number
  /** Devoluciones activas sobre esta venta: bloquean anularla. */
  activeReturns: EntityRef[]
  /** Si es la venta de reemplazo de un cambio: la devolución que la creó. Bloquea anularla. */
  originReturn?: EntityRef
}

export type ReturnedLineView = { name: string; code: string; quantity: number; condition: 'good' | 'damaged'; credit: number }
export type ReplacementLineView = { name: string; code: string; quantity: number; unitPrice: number; total: number }

export type ReturnMovement = Base & {
  type: 'return'
  sale: EntityRef & { customerName: string }
  returned: ReturnedLineView[]
  /** Solo en los cambios. */
  replacement: { sale: EntityRef; lines: ReplacementLineView[] } | null
  credit: number
  replacementTotal: number
  originalDiscount: number
  /** Con signo: 0 sin diferencia, >0 se cobró, <0 se reintegró. */
  difference: number
  /** "Talle incorrecto · Pidió un talle más" */
  reason: string
  resolution: 'exchange' | 'refund'
  /** "+1 Buzo L · −1 Buzo XL" */
  stockAffected: string
}

/** `null` si el movimiento no guardó el stock de esa línea (movimientos viejos). */
export type StockLineView = { name: string; code: string; quantity: number; stockBefore: number | null; stockAfter: number | null }

/** Montos `null` en los ingresos de antes de los costos. */
export type StockInLineView = StockLineView & {
  unitCost: number | null
  subtotalCost: number | null
  costBefore: number | null
  priceBefore: number | null
  priceAfter: number | null
  finalCost: number | null
  finalSubtotal: number | null
}
export type StockInMovement = Base & {
  type: 'stock_in'
  /** '' si la compra no lo tiene. */
  reason: string
  lines: StockInLineView[]
  totalCost: number | null
  extraCosts: { concept: string; amount: number }[]
  extraPerUnit: number | null
  /** Gasto real: mercadería + adicionales. */
  purchaseTotal: number | null
  /** null para el vendedor y en las compras de antes de los pagos. */
  purchase: PurchaseView | null
  /** false para el vendedor: la API no le manda costos. */
  hasCosts: boolean
}
export type StockOutMovement = Base & { type: 'stock_out'; lines: StockLineView[]; reason: string }

export type ProductChangeView = { field: string; before: string; after: string }

export type ProductEditMovement = Base & {
  type: 'product_edit'
  product: { id: string | number; name: string }
  changes: ProductChangeView[]
  reason: string
}

export type CreatedVariantView = { name: string; code: string; price: number; initialStock: number }

export type ProductCreateMovement = Base & {
  type: 'product_create'
  /** '' en las altas cargadas a mano. */
  reason: string
  product: { id: string | number; name: string }
  variants: CreatedVariantView[]
  category: string
  /** "Talle (S, M, L, XL) · Color (Negro)" */
  attributes: string
  /** Ingreso que cargó el stock inicial, si lo hubo. */
  stockEntry?: EntityRef
}

export type MovementDetail =
  | SaleMovement
  | ReturnMovement
  | StockInMovement
  | StockOutMovement
  | ProductEditMovement
  | ProductCreateMovement

export type AddPaymentPayload = { method: PaymentMethod; amount: number }
export type AddPurchasePaymentPayload = AddPaymentPayload & { extraCostId: number | null }
export type VoidPayload = { reason: string }
