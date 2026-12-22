import { useQuery } from '@tanstack/react-query'
import { searchSellableVariants } from '../services/sales-service'

export function useSellableSearch(q: string) {
  const term = q.trim()
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['sale-variants', term],
    queryFn: () => searchSellableVariants(term),
    enabled: term.length > 0,
  })
  return { data: data ?? [], isLoading, isFetching, error, refetch }
}
