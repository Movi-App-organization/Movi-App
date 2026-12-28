import type { Dashboard, DeliveryStatus, PaymentStatus } from '../types/dashboard'
import { parseApiMoney } from '../utils/money'
import { mapHistoryRow } from './movements-mappers'
import type { RawMovementRow } from './movements-mappers'

/** Único lugar que conoce el formato de GET /dashboard. */

export type RawDashboard = {
  soldToday: string
  salesToday: number
  pendingCount: number
  pendingSales: {
    id: number
    ref: string
    customerName: string
    paymentStatus: PaymentStatus
    deliveryStatus: DeliveryStatus
    balance: string
    isBackorder?: boolean
    pendingItems?: { name: string; quantity: number }[]
    createdAt: string
  }[]
  outOfStockCount: number
  recentMovements: RawMovementRow[]
}

/** Montos a pesos enteros (falla si vienen centavos). Las filas recientes tienen la forma del historial. */
export function mapDashboard(raw: RawDashboard): Dashboard {
  return {
    soldToday: parseApiMoney(raw.soldToday),
    salesToday: raw.salesToday,
    pendingCount: raw.pendingCount,
    outOfStockCount: raw.outOfStockCount,
    pendingSales: raw.pendingSales.map((s) => ({
      id: s.id,
      ref: s.ref,
      customerName: s.customerName,
      paymentStatus: s.paymentStatus,
      deliveryStatus: s.deliveryStatus,
      balance: parseApiMoney(s.balance),
      ...(s.isBackorder ? { isBackorder: true } : {}),
      ...(s.pendingItems?.length ? { pendingItems: s.pendingItems } : {}),
      createdAt: s.createdAt,
    })),
    recentMovements: raw.recentMovements.map(mapHistoryRow),
  }
}
