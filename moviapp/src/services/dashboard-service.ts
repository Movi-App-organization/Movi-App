import { apiFetch } from '../lib/api'
import { dashboardPath } from '../utils/period'
import type { Period } from '../utils/period'
import { mapDashboard, mapUnpaidPurchases } from './dashboard-mappers'
import type { RawDashboard, RawUnpaidRow } from './dashboard-mappers'
import type { Dashboard, UnpaidPurchase } from '../types/dashboard'

/** Resumen de Inicio. Un error se propaga: nunca se muestran ceros en su lugar. */
export async function getDashboard(period: Period, isAdmin: boolean): Promise<Dashboard> {
  return mapDashboard(await apiFetch<RawDashboard>(dashboardPath(period, isAdmin)))
}

/** Solo admin: las compras con deuda que muestra el Inicio. */
export async function getUnpaidPurchases(): Promise<UnpaidPurchase[]> {
  const raw = await apiFetch<{ items: RawUnpaidRow[] }>('/movements?type=purchase_unpaid&limit=5')
  return mapUnpaidPurchases(raw.items)
}
