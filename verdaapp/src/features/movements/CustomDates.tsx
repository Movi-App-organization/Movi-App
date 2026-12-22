import { inputClass } from '../../components/ui/fieldStyles'

/** Desde / Hasta del rango "Elegir fechas…". Desde nunca es mayor que Hasta. */
export function CustomDates({
  from,
  to,
  onChange,
  idPrefix,
  className = '',
}: {
  from: string
  to: string
  onChange: (next: { from?: string; to?: string }) => void
  idPrefix: string
  className?: string
}) {
  return (
    <div className={`drop grid grid-cols-2 gap-2 ${className}`}>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${idPrefix}-desde`} className="text-[13px] font-semibold text-ink-700">
          Desde
        </label>
        <input
          id={`${idPrefix}-desde`}
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) => onChange({ from: e.target.value })}
          className={inputClass()}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${idPrefix}-hasta`} className="text-[13px] font-semibold text-ink-700">
          Hasta
        </label>
        <input
          id={`${idPrefix}-hasta`}
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => onChange({ to: e.target.value })}
          className={inputClass()}
        />
      </div>
    </div>
  )
}
