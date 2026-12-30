import type { DeliveryStatus, PaymentStatus, PendingItem, RecentMovement } from './dashboard'

/** View-models del Historial de movimientos. Montos en PESOS ENTEROS. Ajustables cuando exista la API. */

export type MovementTypeFilter =
  | 'all'
  | 'sale'
  | 'return'
  | 'stock_in'
  | 'stock_out'
  | 'product'
  | 'pending'
  | 'purchase_unpaid'
  | 'voided'

export type DateRange = 'today' | '7d' | 'month' | 'custom'

/** Listas de Inicio (solo admin): cobrado o pagado en el período, por fecha de cobro o de pago. */
export type MoneyFilter = 'collected' | 'purchasePaid'

/** Filtros tal como los edita el usuario (viven en la URL). `from`/`to` solo aplican con range = 'custom'. */
export type MovementFilters = {
  q: string
  type: MovementTypeFilter
  range: DateRange
  /** YYYY-MM-DD (Mendoza) o '' */
  from: string
  to: string
  /** null = todos los usuarios */
  userId: string | null
  /** null = todos los productos (URL: ?producto=<id>) */
  productId: string | null
  money?: MoneyFilter
  /** Sin las ventas de reemplazo de un cambio. */
  excludeExchange?: boolean
}

/** Lo que recibe el service: fechas ya resueltas, inclusivas, en zona America/Argentina/Mendoza. */
export type MovementExportParams = {
  q: string
  type: MovementTypeFilter
  /** YYYY-MM-DD o null (sin límite) */
  from: string | null
  to: string | null
  userId: string | null
  productId: string | null
  money?: MoneyFilter
  excludeExchange?: boolean
}

export type SearchMovementsParams = MovementExportParams & {
  /** Página que se pide (desde 1). */
  page: number
}

export type HistoryMovement = RecentMovement & {
  /** Solo ventas; null en el resto. */
  paymentStatus: PaymentStatus | null
  deliveryStatus: DeliveryStatus | null
  balance: number | null
  /** Solo ventas con encargos. */
  isBackorder?: boolean
  pendingItems?: PendingItem[]
  /** Solo compras, y solo para el admin: lo que queda sin pagar. */
  purchaseBalance: number | null
  /** Con `money`: lo cobrado o pagado de este movimiento dentro del período (con signo). */
  periodAmount?: number
}

export type MovementsPage = {
  items: HistoryMovement[]
  page: number
  /** Total que cumple los filtros (para "Ver N movimientos"). */
  total: number
  /** Con `money`: la suma de todo lo filtrado, no solo de la página. */
  periodTotal?: number
}

export type MovementUser = { id: string; name: string }
