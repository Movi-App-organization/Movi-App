import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateProduct } from '../services/products-service'
import type { UpdateProductPayload } from '../types/product-form'

export function useUpdateProduct(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdateProductPayload) => updateProduct(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['product', id] })
      void qc.invalidateQueries({ queryKey: ['products'] })
      void qc.invalidateQueries({ queryKey: ['variants'] })
      void qc.invalidateQueries({ queryKey: ['sale-variants'] })
      void qc.invalidateQueries({ queryKey: ['movements'] })
      // Un ajuste de stock cambia "Sin stock" de Inicio.
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      // Pudieron crearse valores nuevos.
      void qc.invalidateQueries({ queryKey: ['attributes'] })
    },
  })
}
