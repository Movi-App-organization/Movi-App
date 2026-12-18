import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isUnconfirmed } from '../lib/saveFeedback'
import { createReturn } from '../services/returns-service'

export function useCreateReturn() {
  const qc = useQueryClient()
  const invalidate = () => {
    // Cambia el stock, hay una devolución (y quizá una venta de reemplazo) y el historial crece.
    for (const key of ['sales', 'recent-sales', 'sale', 'movements', 'products', 'product', 'variants', 'sale-variants', 'dashboard']) {
      void qc.invalidateQueries({ queryKey: [key] })
    }
  }
  // Sin confirmar (red/timeout): pudo guardarse, así que también se marca el caché como viejo.
  return useMutation({ mutationFn: createReturn, onSuccess: invalidate, onError: (e) => isUnconfirmed(e) && invalidate() })
}
