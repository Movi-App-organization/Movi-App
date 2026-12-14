import type { Dashboard } from '../types/dashboard'
import { usePlaceholderQuery } from './usePlaceholderQuery'

const EMPTY_DASHBOARD: Dashboard = {
  soldToday: 0,
  salesToday: 0,
  pendingCount: 0,
  lowStockCount: 0,
  pendingSales: [],
  recentMovements: [],
}

export function useDashboard() {
  // TODO(api): conectar GET /dashboard (reemplazar por useQuery con el mismo retorno)
  return usePlaceholderQuery<Dashboard>(EMPTY_DASHBOARD)
}
