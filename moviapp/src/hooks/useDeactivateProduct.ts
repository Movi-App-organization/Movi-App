import { useMutation, useQueryClient } from '@tanstack/react-query'
import { deactivateProduct } from '../services/products-service'

export const DEACTIVATE_KEYS = ['product', 'products', 'variants', 'sale-variants', 'movements', 'dashboard']

export function useDeactivateProduct(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) => deactivateProduct(id, reason),
    onSuccess: () => {
      for (const key of DEACTIVATE_KEYS) void qc.invalidateQueries({ queryKey: [key] })
    },
  })
}
