import type { DeliveryStatus, PaymentStatus } from '../types/dashboard'
import { formatMoney } from './format'

type PendingSaleLike = {
  paymentStatus: PaymentStatus
  deliveryStatus: DeliveryStatus
  balance: number
}

/** Etiqueta naranja de una venta pendiente. null si no hay nada pendiente (pagada y entregada). */
export function getPendingLabel(sale: PendingSaleLike): string | null {
  const { paymentStatus, deliveryStatus, balance } = sale
  const delivered = deliveryStatus === 'delivered'

  if (delivered) {
    if (paymentStatus === 'pending') return 'No pagado'
    if (paymentStatus === 'partial') return `Debe ${formatMoney(balance)}`
    return null
  }
  if (paymentStatus === 'paid') return 'No entregado'
  if (paymentStatus === 'partial') return `No entregado · debe ${formatMoney(balance)}`
  return 'Reservado'
}
