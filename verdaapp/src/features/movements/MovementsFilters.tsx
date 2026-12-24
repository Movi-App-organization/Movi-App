import { Chip } from '../../components/ui/Chip'
import { inputClass } from '../../components/ui/fieldStyles'
import type { DateRange, MovementFilters, MovementUser } from '../../types/movements'
import { CustomDates } from './CustomDates'
import { RANGE_OPTIONS, typeChips } from './filters'

/** Chips de tipo (desktop y mobile) y, solo en desktop, selects de fecha y usuario en la misma fila. */
export function MovementsFilters({
  filters,
  users,
  showUser,
  isAdmin,
  onChange,
  onDates,
}: {
  filters: MovementFilters
  users: MovementUser[]
  showUser: boolean
  isAdmin: boolean
  onChange: (next: Partial<MovementFilters>) => void
  onDates: (next: { from?: string; to?: string }) => void
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div
          role="group"
          aria-label="Tipo de movimiento"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {typeChips(isAdmin).map((c) => (
            <Chip key={c.value} pressed={filters.type === c.value} onClick={() => onChange({ type: c.value })}>
              {c.label}
            </Chip>
          ))}
        </div>
        <div className="hidden items-center gap-2.5 md:ml-auto md:flex">
          <label htmlFor="mov-fecha" className="sr-only">
            Fecha
          </label>
          <select
            id="mov-fecha"
            value={filters.range}
            onChange={(e) => onChange({ range: e.target.value as DateRange })}
            className={inputClass(false, 'md:w-[170px]')}
          >
            {RANGE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {showUser && (
            <>
              <label htmlFor="mov-usuario" className="sr-only">
                Usuario
              </label>
              <select
                id="mov-usuario"
                value={filters.userId ?? ''}
                onChange={(e) => onChange({ userId: e.target.value || null })}
                className={inputClass(false, 'md:w-[190px]')}
              >
                <option value="">Todos los usuarios</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>
      {filters.range === 'custom' && (
        <CustomDates
          idPrefix="mov"
          from={filters.from}
          to={filters.to}
          onChange={onDates}
          className="hidden md:ml-auto md:grid md:w-[370px]"
        />
      )}
    </div>
  )
}
