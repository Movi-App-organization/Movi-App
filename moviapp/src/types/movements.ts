import type { DeliveryStatus, PaymentStatus, RecentMovement } from './dashboard'

/** View-models del Historial de movimientos. Montos en PESOS ENTEROS. Ajustables cuando exista la API. */

export type MovementTypeFilter =
  | 'all'
  | 'sale'
  | 'return'
  | 'stock_in'
  | 'stock_out'
  | 'product'
  | 'pending'
  | 'voided'

export type DateRange = 'today' | '7d' | 'month' | 'custom'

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
}

/** Lo que recibe el service: fechas ya resueltas, inclusivas, en zona America/Argentina/Mendoza. */
export type SearchMovementsParams = {
  q: string
  type: MovementTypeFilter
  /** YYYY-MM-DD o null (sin límite) */
  from: string | null
  to: string | null
  userId: string | null
  cursor: string | null
}

export type HistoryMovement = RecentMovement & {
  /** Solo ventas; null en el resto. */
  paymentStatus: PaymentStatus | null
  deliveryStatus: DeliveryStatus | null
  balance: number | null
}

export type MovementsPage = {
  items: HistoryMovement[]
  nextCursor: string | null
  /** Total que cumple los filtros (para "Ver N movimientos"). Opcional. */
  total?: number
}

export type MovementUser = { id: string; name: string }
