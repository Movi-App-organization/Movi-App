import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getDashboard, getUnpaidPurchases } from '../services/dashboard-service'
import type { Period } from '../utils/period'

export function useDashboard(period: Period, isAdmin: boolean) {
  const query = useQuery({
    queryKey: ['dashboard', isAdmin ? period : null],
    queryFn: async () => ({ data: await getDashboard(period, isAdmin), period }),
    // Al cambiar de período se siguen viendo los datos anteriores hasta que llegan los nuevos.
    placeholderData: keepPreviousData,
  })
  return {
    data: query.data?.data ?? null,
    /** El período de los datos que se ven (puede ser el anterior mientras carga). */
    period: query.data?.period ?? period,
    isLoading: query.isLoading,
    isRefreshing: query.isPlaceholderData,
    error: query.error,
    refetch: query.refetch,
  }
}

export function useUnpaidPurchases(enabled: boolean) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'unpaid'],
    queryFn: getUnpaidPurchases,
    enabled,
  })
  return { items: data ?? null, isLoading, error, refetch }
}
