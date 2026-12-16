import { useQuery } from '@tanstack/react-query'
import { ApiError } from '../lib/api'
import { getMovement } from '../services/movements-service'

export function useMovement(id: string | undefined) {
  const { data, isLoading, isSuccess, error, refetch } = useQuery({
    queryKey: ['movement', id],
    queryFn: () => getMovement(id as string),
    enabled: !!id,
    // Un 404 no se reintenta ni cuenta como error de carga.
  })
  const notFound = !id || (isSuccess && data === null) || (error instanceof ApiError && error.status === 404)
  return { data: data ?? null, isLoading, error: notFound ? null : error, notFound, refetch }
}
