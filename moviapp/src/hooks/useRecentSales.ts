import { useQuery } from '@tanstack/react-query'
import { searchSales } from '../services/returns-service'
import { normalizeText } from '../features/returns/returnMath'

/** Sin búsqueda se muestran las 10 ventas recientes. */
export const RECENT_LIMIT = 10
const SEARCH_LIMIT = 25

/** Ventas activas, de la más nueva a la más vieja. La búsqueda ignora tildes y mayúsculas. */
export function useRecentSales(q: string) {
  const term = q.trim()
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['recent-sales', term],
    queryFn: async () => {
      const limit = term ? SEARCH_LIMIT : RECENT_LIMIT
      const found = await searchSales({ q: term, limit })
      const needle = normalizeText(term)
      return found
        .filter((s) => s.status === 'active')
        .filter((s) => !needle || normalizeText(`${s.number} ${s.customerName}`).includes(needle))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, limit)
    },
  })
  return { data: data ?? [], isLoading, isFetching, error, refetch }
}
