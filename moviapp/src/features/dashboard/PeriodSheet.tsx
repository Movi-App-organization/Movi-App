import { DialogShell } from '../../components/ui/DialogShell'
import { PERIODS } from '../../utils/period'
import type { Period } from '../../utils/period'

/** Hoja mobile: elegir un período lo aplica y la cierra. */
export function PeriodSheet({ period, onChange, onClose }: { period: Period; onChange: (next: Period) => void; onClose: () => void }) {
  return (
    <DialogShell labelledBy="periodo-titulo" closeLabel="Cerrar período" onClose={onClose} variant="mobile-sheet" gap="gap-2">
      <p id="periodo-titulo" className="text-h2 text-text">
        Período
      </p>
      <div role="radiogroup" aria-label="Período" className="flex flex-col gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={period === p.value}
            onClick={() => {
              onChange(p.value)
              onClose()
            }}
            className={`h-12 shrink-0 rounded-xl border px-3 text-body-sm font-semibold transition-[background-color,border-color,color,transform] duration-fast ease-out active:scale-[0.97] ${
              period === p.value ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-border bg-surface text-ink-700'
            }`}
          >
            {p.sheetLabel}
          </button>
        ))}
      </div>
    </DialogShell>
  )
}
