/** View-models de Inicio (GET /dashboard). Montos en PESOS ENTEROS. */

export type PaymentStatus = 'pending' | 'partial' | 'paid'
export type DeliveryStatus = 'pending' | 'partial' | 'delivered'

export type MovementType =
  | 'sale'
  | 'stock_in'
  | 'stock_out'
  | 'return'
  | 'product_create'
  | 'product_edit'

export type MovementStatus = 'active' | 'voided'

export type PendingItem = { name: string; quantity: number }

export type PendingSale = {
  id: number | string
  ref: string
  customerName: string
  paymentStatus: PaymentStatus
  deliveryStatus: DeliveryStatus
  balance: number
  /** Nada entregado y todo por encargo. */
  isBackorder?: boolean
  /** Lo que falta entregar en las ventas con encargos. */
  pendingItems?: PendingItem[]
  /** ISO 8601. No figuraba en el shape original: la fila mobile muestra la fecha. */
  createdAt: string
}

export type RecentMovement = {
  id: number | string
  ref: string
  type: MovementType
  /** Solo ediciones: false = baja, true = reactivación. */
  productActive?: boolean
  status: MovementStatus
  detail: string
  amount: number | null
  units: number | null
  userName: string
  /** ISO 8601 */
  createdAt: string
}

export type StockShortageItem = {
  variantId: number
  productId: number
  productName: string
  label: string
  stock: number
}

/** Los campos opcionales son costos: al vendedor la API no se los manda. */
export type Dashboard = {
  /** `salesTotal` es la CANTIDAD de ventas del período; los otros dos son pesos. */
  period: { salesTotal: number; collected?: number; costsPaid?: number }
  current: {
    pendingCount: number
    pendingSales: PendingSale[]
    purchaseDebt?: { total: number; count: number }
    stockValue?: number
    stockShortage?: { total: number; items: StockShortageItem[] }
  }
}

export type UnpaidPurchase = {
  id: number
  ref: string
  supplierName: string | null
  total: number
  balance: number
  createdAt: string
}
