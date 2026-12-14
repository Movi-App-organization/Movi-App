import type { Dashboard } from '../types/dashboard'

const EMPTY_DASHBOARD: Dashboard = {
  soldToday: 0,
  salesToday: 0,
  pendingCount: 0,
  lowStockCount: 0,
  pendingSales: [],
  recentMovements: [],
}

export async function getDashboard(): Promise<Dashboard> {
  // TODO(api): GET /dashboard
  return EMPTY_DASHBOARD
}
