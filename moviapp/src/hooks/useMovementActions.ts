import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { addPurchasePayment, addSalePayment, markSaleDelivered, voidMovement, voidPurchasePayment } from '../services/movements-service'
import type { AddPaymentPayload, AddPurchasePaymentPayload, VoidPayload } from '../types/movement-detail'

/** Todo lo que cambia una acción del detalle: el propio movimiento, el historial, Inicio (ventas
 *  pendientes), el dashboard, productos/stock y la papelera. */
const KEYS = ['movement', 'movements', 'dashboard', 'recent-sales', 'sale', 'sales', 'products', 'product', 'variants', 'sale-variants', 'voided']

export function invalidateMovementData(qc: QueryClient) {
  return Promise.all(KEYS.map((key) => qc.invalidateQueries({ queryKey: [key] })))
}

export function useAddSalePayment(saleId: string | number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: AddPaymentPayload) => addSalePayment(saleId, payload),
    onSuccess: () => invalidateMovementData(qc),
  })
}

export function useMarkSaleDelivered(saleId: string | number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (itemIds?: number[]) => markSaleDelivered(saleId, itemIds),
    onSuccess: () => invalidateMovementData(qc),
  })
}

export function useVoidMovement(id: string | number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: VoidPayload) => voidMovement(id, payload),
    onSuccess: () => invalidateMovementData(qc),
  })
}

/** onSettled: también si falla, porque pudo guardarse o haber cambiado el saldo. */
export function useAddPurchasePayment(id: string | number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: AddPurchasePaymentPayload) => addPurchasePayment(id, payload),
    onSettled: () => invalidateMovementData(qc),
  })
}

export function useVoidPurchasePayment(id: string | number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string | number; reason: string }) => voidPurchasePayment(id, paymentId, { reason }),
    onSettled: () => invalidateMovementData(qc),
  })
}
