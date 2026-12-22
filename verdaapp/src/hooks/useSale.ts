import { useQuery } from '@tanstack/react-query'
import { getSale } from '../services/returns-service'

export function useSale(id: string | number | null) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['sale', id],
    queryFn: () => getSale(id as string | number),
    enabled: id !== null,
  })
  return { data: id === null ? undefined : data, isLoading: id !== null && isLoading, error: id === null ? null : error, refetch }
}
