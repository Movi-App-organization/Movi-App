import { useInfiniteQuery } from '@tanstack/react-query'
import { searchMovements } from '../services/movements-service'
import type { MovementFilters } from '../types/movements'
import { resolveRange } from '../utils/dateRange'

export function useMovements(filters: MovementFilters) {
  const q = filters.q.trim()
  const { from, to } = resolveRange(filters)
  const params = { q, type: filters.type, from, to, userId: filters.userId }
  const query = useInfiniteQuery({
    queryKey: ['movements', params],
    queryFn: ({ pageParam }) => searchMovements({ ...params, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  })
  const pages = query.data?.pages
  return {
    data: pages ? pages.flatMap((p) => p.items) : null,
    total: pages?.[0]?.total,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  }
}
