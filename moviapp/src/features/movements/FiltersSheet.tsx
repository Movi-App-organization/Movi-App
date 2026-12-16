import { useRef } from 'react'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import type { MovementFilters, MovementUser } from '../../types/movements'
import { CustomDates } from './CustomDates'
import { RANGE_OPTIONS } from './filters'

function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`flex h-12 items-center justify-center rounded-xl border px-3 text-body-sm font-semibold transition-[background-color,border-color,color,transform] duration-fast ease-out active:scale-[0.97] ${
        on ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-border bg-surface text-ink-700'
      }`}
    >
      {children}
    </button>
  )
}

/** Hoja mobile con fecha y usuario. Los cambios se aplican al instante; "Ver N movimientos" solo la cierra. */
export function FiltersSheet({
  filters,
  users,
  showUser,
  total,
  onChange,
  onDates,
  onClear,
  onClose,
}: {
  filters: MovementFilters
  users: MovementUser[]
  showUser: boolean
  total: number | undefined
  onChange: (next: Partial<MovementFilters>) => void
  onDates: (next: { from?: string; to?: string }) => void
  onClear: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogA11y(ref, onClose)
  const cta = total === undefined ? 'Ver movimientos' : `Ver ${total} ${total === 1 ? 'movimiento' : 'movimientos'}`

  return (
    <div ref={ref} className="fixed inset-0 z-50 flex flex-col justify-end">
      <button type="button" data-scrim tabIndex={-1} aria-label="Cerrar filtros" onClick={onClose} className="scrim-in absolute inset-0 bg-ink-900/40" />
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby="mov-filtros"
        className="sheet-in relative flex max-h-[90dvh] w-full flex-col gap-3.5 overflow-y-auto rounded-t-[22px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.75rem)] pt-2.5 outline-none"
      >
        <span className="h-[5px] w-10 self-center rounded-pill bg-ink-300" aria-hidden />
        <p id="mov-filtros" className="text-h2 text-text">
          Filtrar
        </p>

        <span className="text-body-sm font-semibold text-ink-700">Fecha</span>
        <div role="radiogroup" aria-label="Fecha" className="grid grid-cols-2 gap-2">
          {RANGE_OPTIONS.map((o) => (
            <Option key={o.value} on={filters.range === o.value} onClick={() => onChange({ range: o.value })}>
              {o.label}
            </Option>
          ))}
        </div>
        {filters.range === 'custom' && <CustomDates idPrefix="sheet" from={filters.from} to={filters.to} onChange={onDates} />}

        {showUser && (
          <>
            <span className="text-body-sm font-semibold text-ink-700">Usuario</span>
            <div role="radiogroup" aria-label="Usuario" className="flex flex-col gap-2">
              <Option on={filters.userId === null} onClick={() => onChange({ userId: null })}>
                Todos los usuarios
              </Option>
              {users.map((u) => (
                <Option key={u.id} on={filters.userId === u.id} onClick={() => onChange({ userId: u.id })}>
                  {u.name}
                </Option>
              ))}
            </div>
          </>
        )}

        <div className="mt-1 flex gap-2">
          <button
            type="button"
            onClick={onClear}
            className="h-[52px] flex-1 rounded-xl border border-border bg-surface text-body font-semibold text-ink-700 transition-transform duration-fast active:scale-[0.97]"
          >
            Limpiar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-[52px] flex-[2] rounded-xl bg-primary-600 text-base font-semibold text-white transition-[transform,background-color] duration-fast active:scale-[0.97] active:bg-primary-700"
          >
            {cta}
          </button>
        </div>
      </div>
    </div>
  )
}
