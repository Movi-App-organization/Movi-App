import { useQuery } from '@tanstack/react-query'
import { getProduct } from '../services/products-service'

export function useProduct(id: string | undefined) {
  const { data, isLoading, isFetchedAfterMount, isSuccess, error, refetch } = useQuery({
    queryKey: ['product', id],
    queryFn: () => getProduct(id as string),
    enabled: !!id,
  })
  // El servicio resuelve null cuando el producto no existe.
  const notFound = !id || (isSuccess && data === null)
  return { data: data ?? null, isLoading, isFetchedAfterMount, error, notFound, refetch }
}
