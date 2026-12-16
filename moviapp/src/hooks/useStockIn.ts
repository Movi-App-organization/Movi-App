import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createStockIn, createStockOut } from '../services/stock-service'

function useInvalidateStock() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['products'] })
    void qc.invalidateQueries({ queryKey: ['product'] })
    void qc.invalidateQueries({ queryKey: ['variants'] })
    void qc.invalidateQueries({ queryKey: ['sale-variants'] })
  }
}

export function useStockIn() {
  const invalidate = useInvalidateStock()
  return useMutation({ mutationFn: createStockIn, onSuccess: invalidate })
}

export function useStockOut() {
  const invalidate = useInvalidateStock()
  return useMutation({ mutationFn: createStockOut, onSuccess: invalidate })
}
