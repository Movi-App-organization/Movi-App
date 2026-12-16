import { Chip } from '../../components/ui/Chip'
import type { TrashFilters as Filters, TrashTypeFilter } from '../../types/trash'
import { TRASH_CHIPS } from './filters'

export function TrashFilters({
  filters,
  countLabel,
  onChange,
}: {
  filters: Filters
  countLabel: string | null
  onChange: (type: TrashTypeFilter) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Tipo de movimiento"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TRASH_CHIPS.map((c) => (
          <Chip key={c.value} pressed={filters.type === c.value} onClick={() => onChange(c.value)}>
            {c.label}
          </Chip>
        ))}
      </div>
      {countLabel && <span className="ml-auto hidden text-[13px] text-text-muted tabular-nums md:block">{countLabel}</span>}
    </div>
  )
}
