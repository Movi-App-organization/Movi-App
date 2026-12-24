import type { PaymentStatus } from '../../types/dashboard'

const STATUS: Record<PaymentStatus, { label: string; tone: string }> = {
  paid: { label: 'Pagado', tone: 'bg-success-50 text-success-700' },
  partial: { label: 'Parcial', tone: 'bg-primary-50 text-primary-700' },
  pending: { label: 'No pagado', tone: 'bg-warning-50 text-warning-700' },
}

export function PayStatusPill({ status }: { status: PaymentStatus }) {
  const { label, tone } = STATUS[status]
  return (
    <span className={`inline-flex h-6 flex-none items-center whitespace-nowrap rounded-pill px-2.5 text-caption font-semibold ${tone}`}>
      {label}
    </span>
  )
}
