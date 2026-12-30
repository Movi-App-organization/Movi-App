import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { PERIODS } from '../../utils/period'
import type { Period } from '../../utils/period'
import { PeriodSheet } from './PeriodSheet'

/** Desktop: grupo de botones. Mobile: un botón que abre la hoja. */
export function PeriodSelector({ period, onChange }: { period: Period; onChange: (next: Period) => void }) {
  const [open, setOpen] = useState(false)
  const current = PERIODS.find((p) => p.value === period)!
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center gap-1.5 self-start rounded-pill border border-border bg-surface px-3.5 text-body-sm font-semibold text-ink-700 transition-transform duration-fast active:scale-[0.97] md:hidden"
      >
        {`Período · ${current.label}`}
        <ChevronDown className="h-4 w-4" aria-hidden />
      </button>
      {open && <PeriodSheet period={period} onChange={onChange} onClose={() => setOpen(false)} />}
      <div role="group" aria-label="Período" className="hidden self-start rounded-control border border-border bg-surface p-0.5 md:inline-flex">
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
    </>
  )
}
