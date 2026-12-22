import type { Discount } from '../../../types/sales'
import { IntInput } from './IntInput'

/** Segmentado % / $ + valor. En % el tope es 100. */
export function DiscountField({
  value,
  onChange,
  label,
  inputLabel,
}: {
  value: Discount
  onChange: (d: Discount) => void
  label: string
  inputLabel: string
}) {
  const seg = (type: Discount['type'], text: string) => {
    const on = value.type === type
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => onChange({ type, value: type === 'percent' ? Math.min(100, value.value) : value.value })}
        className={`h-7 min-w-8 rounded-[7px] px-2.5 text-[12.5px] font-semibold transition-[background-color,color] duration-fast ${
          on ? 'bg-surface text-text shadow-sh-1' : 'text-text-muted hover:text-ink-700'
        }`}
      >
        {text}
      </button>
    )
  }
  return (
    <div className="flex items-center gap-2">
      <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-[9px] bg-ink-100 p-[3px]">
        {seg('percent', '%')}
        {seg('amount', '$')}
      </div>
      <IntInput
        value={value.value}
        max={value.type === 'percent' ? 100 : undefined}
        money={value.type === 'amount'}
        onChange={(n) => onChange({ type: value.type, value: n })}
        aria-label={inputLabel}
        placeholder="0"
        className="h-[34px] w-24"
      />
    </div>
  )
}
