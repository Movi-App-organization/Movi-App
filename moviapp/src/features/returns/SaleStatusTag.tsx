import type { SaleSummary } from '../../types/returns'
import { saleStatusLabel } from './saleStatusLabel'

export function SaleStatusTag({ sale, className = '' }: { sale: Pick<SaleSummary, 'paymentStatus' | 'deliveryStatus' | 'balance' | 'isBackorder'>; className?: string }) {
  const { text, pending } = saleStatusLabel(sale)
  return (
    <span
      className={`inline-flex h-6 items-center whitespace-nowrap rounded-pill px-2.5 text-caption font-semibold tabular-nums ${
        pending ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700'
      } ${className}`}
    >
      {text}
    </span>
  )
}
