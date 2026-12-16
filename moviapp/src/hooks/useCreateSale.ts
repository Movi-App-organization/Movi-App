import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createSale } from '../services/sales-service'

export function useCreateSale() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createSale,
    onSuccess: () => {
      // El stock bajó y hay una venta nueva.
      for (const key of ['products', 'product', 'variants', 'sale-variants', 'recent-sales', 'movements', 'dashboard']) {
        void qc.invalidateQueries({ queryKey: [key] })
      }
    },
  })
}
