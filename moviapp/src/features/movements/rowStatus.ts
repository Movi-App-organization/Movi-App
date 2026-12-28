import type { HistoryMovement } from '../../types/movements'
import { formatMoney } from '../../utils/format'
import { getPendingLabel } from '../../utils/sales'

export type RowStatus = { label: string; tone: 'active' | 'pending' | 'voided' }

/** Estado de la fila: anulado, venta pendiente (etiqueta naranja de getPendingLabel) o activo. */
export function getRowStatus(m: HistoryMovement): RowStatus {
  if (m.status === 'voided') return { label: 'Anulado', tone: 'voided' }
  if (m.type === 'sale' && m.paymentStatus && m.deliveryStatus) {
    const label = getPendingLabel({ paymentStatus: m.paymentStatus, deliveryStatus: m.deliveryStatus, balance: m.balance ?? 0, isBackorder: m.isBackorder })
    if (label) return { label, tone: 'pending' }
  }
  if (m.type === 'stock_in' && m.purchaseBalance) return { label: `Debe ${formatMoney(m.purchaseBalance)}`, tone: 'pending' }
  return { label: 'Activo', tone: 'active' }
}

export const STATUS_TONE: Record<RowStatus['tone'], string> = {
  active: 'bg-success-50 text-success-700',
  pending: 'bg-warning-50 text-warning-700',
  voided: 'bg-ink-100 text-ink-500',
}
