import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isUnconfirmed } from '../lib/saveFeedback'
import { createSale } from '../services/sales-service'

export function useCreateSale() {
  const qc = useQueryClient()
  const invalidate = () => {
    // El stock bajó y hay una venta nueva.
    for (const key of ['products', 'product', 'variants', 'sale-variants', 'recent-sales', 'movements', 'dashboard']) {
      void qc.invalidateQueries({ queryKey: [key] })
    }
  }
  // Sin confirmar (red/timeout): pudo guardarse, así que también se marca el caché como viejo.
  return useMutation({ mutationFn: createSale, onSuccess: invalidate, onError: (e) => isUnconfirmed(e) && invalidate() })
}
