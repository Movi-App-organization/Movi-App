import type { SaleSummary } from '../../types/returns'
import { getPendingLabel } from '../../utils/sales'

/** Etiqueta del estado de una venta: naranja si queda algo pendiente, verde si está pagada y entregada. */
export function saleStatusLabel(s: Pick<SaleSummary, 'paymentStatus' | 'deliveryStatus' | 'balance' | 'isBackorder'>): { text: string; pending: boolean } {
  const pending = getPendingLabel(s)
  return pending ? { text: pending, pending: true } : { text: 'Pagada y entregada', pending: false }
}
