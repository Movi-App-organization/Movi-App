import { useQuery } from '@tanstack/react-query'
import { searchVariants } from '../services/stock-service'

export function useVariantSearch(q: string) {
  const term = q.trim()
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['variants', term],
    queryFn: () => searchVariants(term),
    enabled: term.length > 0,
  })
  return { results: data ?? [], isFetching, isError, refetch }
}
