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
    },
  })
}
