import { SlidersHorizontal } from 'lucide-react'
import { SearchBox } from './SearchBox'

export function MovementsHeader({
  q,
  activeCount,
  onSearch,
  onOpenFilters,
}: {
  q: string
  activeCount: number
  onSearch: (q: string) => void
  onOpenFilters: () => void
}) {
  return (
    <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-text md:text-[26px]">
            <span className="md:hidden">Movimientos</span>
            <span className="hidden md:inline">Historial de movimientos</span>
          </h1>
          <p className="mt-1 hidden text-body-sm text-text-muted md:block">
            Todo cambio de stock o de productos, con quién, cuándo y por qué. Nada se borra: se anula.
          </p>
        </div>
        <button
          type="button"
          aria-label={activeCount > 0 ? `Filtrar por fecha y usuario, ${activeCount} filtros activos` : 'Filtrar por fecha y usuario'}
          onClick={onOpenFilters}
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100 md:hidden"
        >
          <SlidersHorizontal className="h-5 w-5" aria-hidden />
          {activeCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-pill bg-primary-600 px-1.5 text-[11px] font-bold text-on-action tabular-nums">
              {activeCount}
            </span>
          )}
        </button>
      </div>
      <SearchBox value={q} onChange={onSearch} className="md:w-[340px] md:max-w-full" />
    </header>
  )
}
