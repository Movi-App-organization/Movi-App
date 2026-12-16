import { useQuery } from '@tanstack/react-query'
import { listMovementUsers } from '../services/movements-service'

export function useMovementUsers(enabled: boolean) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['movement-users'],
    queryFn: listMovementUsers,
    enabled,
  })
  return { data: data ?? [], isLoading, error, refetch }
}
