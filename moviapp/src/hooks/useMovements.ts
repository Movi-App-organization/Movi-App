import { useInfiniteQuery } from '@tanstack/react-query'
import { dedupeById, hasMorePages } from '../services/movements-mappers'
import { MOVEMENTS_PAGE_SIZE, searchMovements } from '../services/movements-service'
import type { MovementFilters } from '../types/movements'
import { resolveRange } from '../utils/dateRange'

export function useMovements(filters: MovementFilters) {
  const q = filters.q.trim()
  const { from, to } = resolveRange(filters)
  const { money, excludeExchange } = filters
  const params = {
    q,
    type: filters.type,
    from,
    to,
    userId: filters.userId,
    productId: filters.productId,
    ...(money ? { money } : {}),
    ...(excludeExchange ? { excludeExchange } : {}),
  }
  const query = useInfiniteQuery({
    queryKey: ['movements', params],
    queryFn: ({ pageParam }) => searchMovements({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (hasMorePages(last.page, MOVEMENTS_PAGE_SIZE, last.total) ? last.page + 1 : undefined),
  })
  const pages = query.data?.pages
  return {
    /** Filtros con las fechas ya resueltas: la exportación usa exactamente estos. */
    params,
    // Si se creó un movimiento entre dos páginas, las filas se corren: no se repite ninguna.
    data: pages ? dedupeById(pages.map((p) => p.items)) : null,
    total: pages?.[0]?.total,
    periodTotal: pages?.[0]?.periodTotal,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  }
}
