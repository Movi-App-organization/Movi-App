import type { ReactNode } from 'react'
import type { StockStatus } from '../../types/products'

type Tone = 'success' | 'warning' | 'danger'

const tones: Record<Tone, string> = {
  success: 'bg-success-50 text-success-700',
  warning: 'bg-warning-50 text-warning-700',
  danger: 'bg-danger-50 text-danger-700',
}

export function Badge({
  tone,
  dot = false,
  className = '',
  children,
}: {
  tone: Tone
  dot?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 text-caption font-semibold tabular-nums ${tones[tone]} ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  )
}

const statusTone: Record<StockStatus, Tone> = { ok: 'success', low: 'warning', out: 'danger' }
const statusLabel: Record<StockStatus, string> = { ok: 'Stock OK', low: 'Stock bajo', out: 'Agotado' }

export function StockBadge({
  status,
  children,
  dot = true,
}: {
  status: StockStatus
  children?: ReactNode
  dot?: boolean
}) {
  return (
    <Badge tone={statusTone[status]} dot={dot}>
      {children ?? statusLabel[status]}
    </Badge>
  )
}
