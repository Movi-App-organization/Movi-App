import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isUnconfirmed } from '../lib/saveFeedback'
import { createStockIn, createStockOut } from '../services/stock-service'

function useInvalidateStock() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['products'] })
    void qc.invalidateQueries({ queryKey: ['product'] })
    void qc.invalidateQueries({ queryKey: ['variants'] })
    void qc.invalidateQueries({ queryKey: ['sale-variants'] })
    // Historial e Inicio: el movimiento nuevo y los números del día.
    void qc.invalidateQueries({ queryKey: ['movements'] })
    // El detalle de una venta por encargo muestra el stock para saber si ya se puede entregar.
    void qc.invalidateQueries({ queryKey: ['movement'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
  }
}

export function useStockIn() {
  const invalidate = useInvalidateStock()
  // Sin confirmar (red/timeout): pudo guardarse, así que también se marca el caché como viejo.
  return useMutation({ mutationFn: createStockIn, onSuccess: invalidate, onError: (e) => isUnconfirmed(e) && invalidate() })
}

export function useStockOut() {
  const invalidate = useInvalidateStock()
  return useMutation({ mutationFn: createStockOut, onSuccess: invalidate, onError: (e) => isUnconfirmed(e) && invalidate() })
}
