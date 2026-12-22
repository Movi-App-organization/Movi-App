import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createProduct } from '../services/products-service'

export function useCreateProduct() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createProduct,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['products'] })
      // Las variantes nuevas tienen que aparecer en los buscadores de Ingreso, Egreso y Venta.
      void qc.invalidateQueries({ queryKey: ['variants'] })
      void qc.invalidateQueries({ queryKey: ['sale-variants'] })
      void qc.invalidateQueries({ queryKey: ['movements'] })
      // El stock inicial cambia "Sin stock" de Inicio.
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}
