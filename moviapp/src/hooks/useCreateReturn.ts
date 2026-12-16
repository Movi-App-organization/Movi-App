import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createReturn } from '../services/returns-service'

export function useCreateReturn() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createReturn,
    onSuccess: () => {
      // Cambia el stock, hay una devolución (y quizá una venta de reemplazo) y el historial crece.
      for (const key of ['sales', 'recent-sales', 'sale', 'movements', 'products', 'product', 'variants', 'sale-variants', 'dashboard']) {
        void qc.invalidateQueries({ queryKey: [key] })
      }
    },
  })
}
