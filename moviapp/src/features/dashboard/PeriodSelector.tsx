import { PERIODS } from '../../utils/period'
import type { Period } from '../../utils/period'

export function PeriodSelector({ period, onChange }: { period: Period; onChange: (next: Period) => void }) {
  return (
    <div role="group" aria-label="Período" className="inline-flex self-start rounded-control border border-border bg-surface p-0.5">
      {PERIODS.map((p) => (
        <button
          key={p.value}
          type="button"
          aria-pressed={period === p.value}
          onClick={() => onChange(p.value)}
          className={`h-8 rounded-[8px] px-3 text-body-sm font-semibold transition-colors duration-fast ${
            period === p.value ? 'bg-primary-50 text-primary-700' : 'text-ink-700 hover:bg-ink-50'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}
