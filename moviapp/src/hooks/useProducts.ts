import { useQuery } from '@tanstack/react-query'
import { getProducts } from '../services/products-service'
import type { ProductFilters } from '../types/products'

export function useProducts(filters: ProductFilters) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['products', filters],
    queryFn: () => getProducts(filters),
  })
  return { data: data ?? null, isLoading, error, refetch }
}
