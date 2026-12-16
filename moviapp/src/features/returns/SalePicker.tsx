import { Loader2, Search } from 'lucide-react'
import { useId } from 'react'
import { useIsDesktop } from '../../hooks/useMediaQuery'
import { Button } from '../../components/ui/Button'
import { formatMoney, formatWhen } from '../../utils/format'
import type { SaleDetail, SaleSummary } from '../../types/returns'
import { hasGeneralDiscount } from './returnMath'
import { SaleStatusTag } from './SaleStatusTag'

const meta = (s: SaleSummary) => `${formatWhen(s.createdAt)} · ${s.units} ${s.units === 1 ? 'producto' : 'productos'}`

export function SalePicker({
  query,
  onQuery,
  recent,
  recentLoading,
  recentFetching,
  recentError,
  onRetry,
  onPick,
  loadingId,
  selected,
  selectedLoading,
  selectedError,
  onRetrySelected,
  notice,
  onClear,
}: {
  query: string
  onQuery: (q: string) => void
  recent: SaleSummary[]
  recentLoading: boolean
  recentFetching: boolean
  recentError: boolean
  onRetry: () => void
  onPick: (s: SaleSummary) => void
  /** Venta cuyo detalle se está cargando. */
  loadingId: string | number | null
  selected: SaleDetail | undefined
  selectedLoading: boolean
  selectedError: boolean
  onRetrySelected: () => void
  /** Aviso de venta no saldada. */
  notice: React.ReactNode
  /** null si no hay venta elegida ni cargándose. */
  onClear: (() => void) | null
}) {
  const uid = useId()
  const desktop = useIsDesktop()
  const showList = !selected && !selectedLoading
  return (
    <section aria-label="Venta original" className="flex flex-col gap-3.5 rounded-[14px] border border-border bg-surface p-3.5 shadow-sh-1 md:rounded-card md:p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-text">Venta original</h2>
        {onClear && (
          <Button variant="ghost" size="sm" onClick={onClear} className="text-ink-700 hover:bg-ink-100">
            Cambiar venta
          </Button>
        )}
      </div>

      {selectedLoading && (
        <p role="status" className="flex items-center gap-2 text-body-sm text-text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando la venta…
        </p>
      )}
      {selectedError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-[13px] text-danger-700">
          No pudimos cargar la venta.
          <button type="button" onClick={onRetrySelected} className="rounded-sm px-2 py-1 font-semibold text-primary-700 hover:bg-primary-50">
            Reintentar
          </button>
        </div>
      )}

      {selected && (
        <div className="item-in flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-xl bg-ink-50 px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-body-sm font-semibold text-text">
              <span className="font-mono">{selected.number}</span> · {selected.customerName}
            </p>
            <p className="text-[12.5px] tabular-nums text-text-muted">{meta(selected)}</p>
          </div>
          <SaleStatusTag sale={selected} />
          <div className="text-right">
            <p className="text-[15px] font-bold tabular-nums text-text">{formatMoney(selected.total)}</p>
            {hasGeneralDiscount(selected) && (
              <p className="text-[12.5px] tabular-nums text-text-muted">Descuento general −{formatMoney(selected.subtotal - selected.total)}</p>
            )}
          </div>
        </div>
      )}

      {notice}

      {showList && (
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-text-muted" aria-hidden />
            <label htmlFor={`${uid}-q`} className="sr-only">
              Buscar venta
            </label>
            <input
              id={`${uid}-q`}
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              autoComplete="off"
              placeholder={desktop ? 'Buscar por número de venta o nombre del cliente' : 'Número de venta o cliente'}
              className="h-12 w-full rounded-xl border border-border bg-surface pl-11 pr-10 text-[15px] text-text transition-[border-color,box-shadow] duration-fast placeholder:text-text-muted hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)] focus:outline-none"
            />
            {recentFetching && !recentLoading && <Loader2 className="absolute right-3.5 top-3.5 h-5 w-5 animate-spin text-text-muted" aria-hidden />}
          </div>
          <p className="text-[13px] font-semibold text-ink-700">{query.trim() ? 'Resultados' : 'Ventas recientes'}</p>
          <div role="listbox" aria-label="Ventas recientes" className="flex flex-col gap-1">
            {recentLoading && <p className="px-1 py-2 text-body-sm text-text-muted">Cargando ventas…</p>}
            {recentError && (
              <div role="alert" className="flex items-center justify-between gap-3 px-1 py-2 text-body-sm text-danger-700">
                No pudimos traer las ventas. Revisá tu conexión.
                <button type="button" onClick={onRetry} className="rounded-sm px-2 py-1 font-semibold text-primary-700 hover:bg-primary-50">
                  Reintentar
                </button>
              </div>
            )}
            {recent.map((r) => (
              <button
                key={r.id}
                type="button"
                role="option"
                aria-selected={false}
                disabled={loadingId !== null}
                onClick={() => onPick(r)}
                className="res flex min-h-14 w-full items-center gap-3 rounded-control px-2.5 py-2 text-left transition-colors duration-fast hover:bg-primary-50/60 disabled:opacity-60"
              >
                <span className="w-16 flex-none font-mono text-[12.5px] font-semibold text-text max-md:hidden">{r.number}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-semibold text-text">
                    <span className="font-mono text-[12.5px] md:hidden">{r.number} · </span>
                    {r.customerName}
                  </span>
                  <span className="block truncate text-[12.5px] tabular-nums text-text-muted">{meta(r)}</span>
                </span>
                <SaleStatusTag sale={r} className="max-md:hidden" />
                <span className="flex flex-none flex-col items-end gap-0.5">
                  <span className="text-body-sm font-bold tabular-nums text-text">{formatMoney(r.total)}</span>
                  <SaleStatusTag sale={r} className="md:hidden" />
                </span>
                {loadingId === r.id && <Loader2 className="h-4 w-4 flex-none animate-spin text-text-muted" aria-hidden />}
              </button>
            ))}
            {!recentLoading && !recentError && recent.length === 0 && (
              <p className="px-1 py-3 text-body-sm text-text-muted">
                {query.trim() ? `No hay ventas con «${query.trim()}». Probá con otro nombre o número.` : 'Todavía no hay ventas registradas.'}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
