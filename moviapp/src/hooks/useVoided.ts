import { useInfiniteQuery } from '@tanstack/react-query'
import { dedupeById, hasMorePages } from '../services/movements-mappers'
import { MOVEMENTS_PAGE_SIZE } from '../services/movements-service'
import { listVoided } from '../services/trash-service'
import type { TrashFilters } from '../types/trash'

export function useVoided(filters: TrashFilters) {
  const params = { q: filters.q.trim(), type: filters.type }
  const query = useInfiniteQuery({
    queryKey: ['voided', params],
    queryFn: ({ pageParam }) => listVoided({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (hasMorePages(last.page, MOVEMENTS_PAGE_SIZE, last.total) ? last.page + 1 : undefined),
  })
  const pages = query.data?.pages
  return {
    data: pages ? dedupeById(pages.map((p) => p.items)) : null,
    total: pages?.[0]?.total,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  }
}
