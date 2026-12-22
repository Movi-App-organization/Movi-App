import { Minus, Plus } from 'lucide-react'

const btn =
  'step-btn flex h-11 w-11 items-center justify-center rounded-control text-ink-700 hover:bg-ink-100 disabled:cursor-not-allowed disabled:text-ink-300 disabled:hover:bg-transparent md:h-[34px] md:w-[34px] md:rounded-control'

/** Stepper −/+ entre `min` y `max` (44 px en mobile, 36 px en desktop). */
export function QtyStepper({
  value,
  min,
  max,
  name,
  disabled = false,
  onChange,
}: {
  value: number
  min: number
  max: number
  name: string
  disabled?: boolean
  onChange: (n: number) => void
}) {
  return (
    <div className="inline-flex items-center rounded-xl border border-border bg-surface md:rounded-control">
      <button type="button" aria-label={`Restar una de ${name}`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)} className={btn}>
        <Minus className="h-4 w-4 md:h-3.5 md:w-3.5" strokeWidth={2.4} aria-hidden />
      </button>
      <span className="w-9 text-center text-base font-bold tabular-nums md:w-8 md:text-sm" aria-label={`Cantidad: ${value}`}>
        {value}
      </span>
      <button type="button" aria-label={`Sumar una de ${name}`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)} className={`${btn} text-primary-600`}>
        <Plus className="h-4 w-4 md:h-3.5 md:w-3.5" strokeWidth={2.4} aria-hidden />
      </button>
    </div>
  )
}
