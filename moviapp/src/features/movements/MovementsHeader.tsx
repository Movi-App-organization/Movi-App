import { SlidersHorizontal } from 'lucide-react'
import { exportMovements } from '../../services/movements-service'
import type { MovementExportParams } from '../../types/movements'
import { ExportButton } from '../export/ExportButton'
import { SearchBox } from './SearchBox'

const EXPORT_HINT = 'Exporta con los filtros actuales'

export function MovementsHeader({
  q,
  activeCount,
  onSearch,
  onOpenFilters,
  exportParams,
}: {
  q: string
  activeCount: number
  onSearch: (q: string) => void
  onOpenFilters: () => void
  exportParams: MovementExportParams
}) {
  const download = () => exportMovements(exportParams)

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
        <div className="flex shrink-0 gap-2 md:hidden">
          <ExportButton label="Exportar" look="icon" title={EXPORT_HINT} download={download} />
          <button
            type="button"
            aria-label={activeCount > 0 ? `Filtrar por fecha y usuario, ${activeCount} filtros activos` : 'Filtrar por fecha y usuario'}
            onClick={onOpenFilters}
            className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden />
            {activeCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-pill bg-primary-600 px-1.5 text-[11px] font-bold text-white tabular-nums">
                {activeCount}
              </span>
            )}
          </button>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <SearchBox value={q} onChange={onSearch} className="min-w-0 flex-1 md:w-[220px] md:max-w-full md:flex-none xl:w-[340px]" />
        <div className="hidden md:block">
          <ExportButton label="Exportar" title={EXPORT_HINT} download={download} />
        </div>
      </div>
    </header>
  )
}
