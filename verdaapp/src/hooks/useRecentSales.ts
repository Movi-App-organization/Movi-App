import { useQuery } from '@tanstack/react-query'
import { searchSales } from '../services/returns-service'

/** Sin búsqueda se muestran las 10 ventas recientes. */
export const RECENT_LIMIT = 10
const SEARCH_LIMIT = 25

/** La API devuelve las ventas activas de la más nueva a la más vieja y busca sin importar tildes. */
export function useRecentSales(q: string) {
  const term = q.trim()
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['recent-sales', term],
    queryFn: () => searchSales({ q: term, limit: term ? SEARCH_LIMIT : RECENT_LIMIT }),
  })
  return { data: data ?? [], isLoading, isFetching, error, refetch }
}
