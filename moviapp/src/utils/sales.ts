import type { DeliveryStatus, PaymentStatus } from '../types/dashboard'
import { formatMoney } from './format'

type PendingSaleLike = {
  paymentStatus: PaymentStatus
  deliveryStatus: DeliveryStatus
  balance: number
  /** Nada entregado y todo por encargo. */
  isBackorder?: boolean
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
  const word = sale.isBackorder ? 'Por encargo' : deliveryStatus === 'partial' ? 'Entrega parcial' : null
  if (word) return paymentStatus === 'paid' ? word : `${word} · debe ${formatMoney(balance)}`
  if (paymentStatus === 'paid') return 'No entregado'
  if (paymentStatus === 'partial') return `No entregado · debe ${formatMoney(balance)}`
  return 'Reservado'
}

/** "Falta entregar: 2 × Camisa lisa · M, 1 × Gorra". null si no hay nada que listar. */
export const pendingItemsText = (items?: { name: string; quantity: number }[]) =>
  items?.length ? `Falta entregar: ${items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}` : null
