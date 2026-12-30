import { Link } from 'react-router'
import type { HistoryMovement } from '../../types/movements'
import { formatMoney } from '../../utils/format'
import { formatTimeMendoza } from '../../utils/dateRange'
import type { DayGroup } from '../../utils/dateRange'
import { formatMovementAmount, getTypeMeta } from '../../utils/movements'
import { PeriodAmount } from './PeriodAmount'
import { getRowStatus } from './rowStatus'
import { pendingItemsText } from '../../utils/sales'

const STATUS_TEXT = { active: '', pending: 'text-warning-700', voided: 'text-ink-500' } as const

function Card({ m }: { m: HistoryMovement }) {
  const meta = getTypeMeta(m.type, m.productActive)
  const voided = m.status === 'voided'
  const status = getRowStatus(m)
  const strike = voided ? 'line-through' : ''
  return (
    <Link
      to={`/movimientos/${m.id}`}
      className={`row-link item-in flex items-center gap-3 rounded-card border border-border bg-surface px-3 py-3.5 ${voided ? 'opacity-60' : ''}`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-control ${meta.tone}`}>
        <meta.icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[3px] leading-[1.4]">
        <span className="text-body-sm font-semibold text-text">
          {meta.label} <span className={`font-mono text-[11.5px] font-medium text-text-muted ${strike}`}>{m.ref}</span>
        </span>
        <span className="truncate text-[12.5px] text-text-muted tabular-nums">
          {formatTimeMendoza(m.createdAt)} · {m.detail}
        </span>
        {m.pendingItems && !voided && <span className="text-[12.5px] text-warning-700 tabular-nums">{pendingItemsText(m.pendingItems)}</span>}
        {status.tone !== 'active' && <span className={`text-caption font-semibold ${STATUS_TEXT[status.tone]}`}>{status.label}</span>}
      </span>
      <span className={`whitespace-nowrap text-body-sm font-bold tabular-nums ${strike}`}>{m.periodAmount !== undefined ? <PeriodAmount value={m.periodAmount} /> : formatMovementAmount(m, formatMoney)}</span>
    </Link>
  )
}

export function MovementCards({ groups }: { groups: DayGroup<HistoryMovement>[] }) {
  return (
    <div className="md:hidden">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.label}>
          <p className="pb-2 pt-3 text-caption font-bold uppercase tracking-[0.05em] text-ink-600">{g.label}</p>
          <div className="flex flex-col gap-2.5">
            {g.items.map((m) => (
              <Card key={m.id} m={m} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
