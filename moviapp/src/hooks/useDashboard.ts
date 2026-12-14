import { useQuery } from '@tanstack/react-query'
import { getDashboard } from '../services/dashboard-service'

export function useDashboard() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
  })
  return { data: data ?? null, isLoading, error, refetch }
}
