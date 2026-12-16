import { useInfiniteQuery } from '@tanstack/react-query'
import { listVoided } from '../services/trash-service'
import type { TrashFilters } from '../types/trash'

export function useVoided(filters: TrashFilters) {
  const params = { q: filters.q.trim(), type: filters.type }
  const query = useInfiniteQuery({
    queryKey: ['voided', params],
    queryFn: ({ pageParam }) => listVoided({ ...params, cursor: pageParam }),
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
