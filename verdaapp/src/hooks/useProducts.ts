import { useInfiniteQuery } from '@tanstack/react-query'
import { getProducts } from '../services/products-service'
import type { ProductFilters, ProductListItem } from '../types/products'

/** Listado paginado (scroll infinito). Descarta ids repetidos: un alta entre páginas corre los límites. */
export function useProducts(filters: ProductFilters) {
  const key = { ...filters, q: filters.q.trim() }
  const query = useInfiniteQuery({
    queryKey: ['products', key],
    queryFn: ({ pageParam }) => getProducts(key, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.limit < last.total ? last.page + 1 : undefined),
  })
  const pages = query.data?.pages
  let items: ProductListItem[] | null = null
  if (pages) {
    const seen = new Set<string>()
    items = pages
      .flatMap((p) => p.items)
      .filter((p) => (seen.has(String(p.id)) ? false : (seen.add(String(p.id)), true)))
  }
  return {
    items,
    total: pages?.[0]?.total ?? 0,
    totals: pages?.[0]?.totals,
    shortageCount: pages?.[0]?.shortageCount,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
  }
}
