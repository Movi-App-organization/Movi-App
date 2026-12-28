import { useMutation, useQueryClient } from '@tanstack/react-query'
import { deactivateProduct, reactivateProduct } from '../services/products-service'

/** Lo que cambia al dar de baja o reactivar: productos, buscadores, movimientos, Papelera e Inicio. */
export const STATUS_KEYS = ['product', 'products', 'variants', 'sale-variants', 'movement', 'movements', 'dashboard', 'voided']

function useStatusMutation<T>(mutationFn: (reason: string) => Promise<T>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      for (const key of STATUS_KEYS) void qc.invalidateQueries({ queryKey: [key] })
    },
  })
}

export const useDeactivateProduct = (id: string) => useStatusMutation((reason) => deactivateProduct(id, reason))
export const useReactivateProduct = (id: string) => useStatusMutation((reason) => reactivateProduct(id, reason))
