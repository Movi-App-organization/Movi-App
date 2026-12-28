import { useQueryClient } from '@tanstack/react-query'
import { Loader2, Search } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useIsDesktop } from '../../../hooks/useMediaQuery'
import { useSellableSearch } from '../../../hooks/useSellableSearch'
import { searchSellableVariants } from '../../../services/sales-service'
import type { SaleVariant } from '../../../types/sales'
import { formatMoney } from '../../../utils/format'
import { lineName } from './saleMath'

const stockInfo = (stock: number, reserved = 0) =>
  stock === 0
    ? { text: reserved > 0 ? 'Encargada' : 'Sin stock', cls: 'text-danger-700' }
    : { text: `Stock ${stock}`, cls: stock <= 3 ? 'text-warning-700' : 'text-success-700' }

/**
 * Buscador grande de la venta (combobox). Código exacto + Enter agrega directo; si no hay exacto,
 * Enter agrega la primera coincidencia. Esc limpia. En la venta, lo que no tiene stock se ofrece por encargo.
 */
export function SaleSearch({
  inputRef,
  onPick,
  compact = false,
  placeholder,
  label = 'Código o referencia del producto',
}: {
  inputRef: React.RefObject<HTMLInputElement | null>
  onPick: (v: SaleVariant) => void
  /** Versión chica (reemplazo en Devolución). Por defecto: el buscador grande de la venta. */
  compact?: boolean
  placeholder?: string
  label?: string
}) {
  const uid = useId()
  const desktop = useIsDesktop()
  const listId = `${uid}-list`
  const qc = useQueryClient()
  const boxRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState(false)

  const debounced = useDebouncedValue(query, 250)
  const term = query.trim()
  const { data, isFetching, error, refetch } = useSellableSearch(debounced)
  const searching = term !== '' && (debounced.trim() !== term || isFetching)
  const shown = debounced.trim() === term ? data : []
  const showPanel = open && term !== ''
  const act = active < shown.length ? active : -1
  const err = Boolean(error) || scanError

  const pick = (v: SaleVariant) => {
    onPick(v)
    setQuery('')
    setOpen(false)
    setActive(-1)
    inputRef.current?.focus()
  }

  const submit = async () => {
    setScanning(true)
    setScanError(false)
    try {
      const found = await qc.fetchQuery({
        queryKey: ['sale-variants', term],
        queryFn: () => searchSellableVariants(term),
        staleTime: 0,
      })
      const exact = found.find((v) => v.code.toLowerCase() === term.toLowerCase())
      const target = exact ?? found[0]
      if (target) pick(target)
      else setOpen(true)
    } catch {
      setScanError(true)
      setOpen(true)
    } finally {
      setScanning(false)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (shown.length ? (i + 1) % shown.length : -1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (shown.length ? (i <= 0 ? shown.length - 1 : i - 1) : -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (act >= 0) pick(shown[act])
      else if (term) void submit()
    } else if (e.key === 'Escape') {
      // Esc limpia el buscador (y no se propaga a otros atajos).
      e.stopPropagation()
      setQuery('')
      setOpen(false)
      setActive(-1)
      setScanError(false)
    }
  }

  return (
    <div
      ref={boxRef}
      className="relative"
      onBlur={(e) => {
        if (!boxRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <Search
        className={
          compact
            ? 'pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-text-muted'
            : 'pointer-events-none absolute left-4 top-4 h-[22px] w-[22px] text-primary-600 md:left-[15px] md:top-[18px] md:h-6 md:w-6'
        }
        aria-hidden
      />
      <label htmlFor={`${uid}-q`} className="sr-only">
        {label}
      </label>
      <input
        ref={inputRef}
        id={`${uid}-q`}
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showPanel && act >= 0 ? `${uid}-opt-${act}` : undefined}
        autoComplete="off"
        value={query}
        placeholder={placeholder ?? (desktop ? 'Escaneá o escribí el código · Enter para agregar' : 'Código del producto')}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(-1)
          setOpen(true)
          setScanError(false)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={
          compact
            ? 'h-12 w-full rounded-xl border border-border bg-surface pl-11 pr-11 text-[15px] text-text transition-[border-color,box-shadow] duration-fast placeholder:text-text-muted hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)] focus:outline-none'
            : 'h-[52px] w-full rounded-[14px] border-2 border-primary-600 bg-surface pl-12 pr-16 font-mono text-[17px] font-medium text-text shadow-[0_0_0_4px_var(--color-primary-100)] placeholder:font-sans placeholder:text-[15px] placeholder:font-normal placeholder:text-text-muted focus:outline-none md:h-[60px] md:pl-[52px] md:text-[19px] md:placeholder:text-[17px]'
        }
      />
      {searching || scanning ? (
        <Loader2 className={`absolute h-5 w-5 animate-spin text-text-muted ${compact ? 'right-3.5 top-3.5' : 'right-4 top-4 md:top-5'}`} aria-hidden />
      ) : compact ? null : (
        <kbd className="pointer-events-none absolute right-3.5 top-3.5 hidden rounded-md border border-border bg-ink-50 px-2 py-1 font-sans text-xs font-semibold text-text-muted md:top-[17px] md:block">
          Enter
        </kbd>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {showPanel && !searching && !err ? (shown.length ? `${shown.length} resultados` : 'Sin resultados') : ''}
      </p>

      {showPanel && (
        <div className="drop absolute inset-x-0 top-[calc(100%+6px)] z-30 rounded-card border border-border bg-surface p-1.5 shadow-[0_8px_24px_rgb(15_23_42/0.12)]">
          {err ? (
            <div role="alert" className="flex items-center justify-between gap-3 px-3 py-3 text-body-sm text-danger-700">
              No pudimos buscar. Revisá tu conexión.
              <button
                type="button"
                onClick={() => {
                  setScanError(false)
                  void refetch()
                }}
                className="rounded-sm px-2 py-1 font-semibold text-primary-700 hover:bg-primary-50"
              >
                Reintentar
              </button>
            </div>
          ) : (
            <ul id={listId} role="listbox" aria-label="Coincidencias" className="m-0 list-none p-0">
              {shown.map((r, i) => {
                const s = stockInfo(r.stock, r.reserved)
                // En Devolución (compact) no hay encargos: sin etiqueta.
                const tag = !compact && r.stock === 0 && (
                  <span className="whitespace-nowrap rounded-pill bg-warning-100 px-2 py-0.5 text-[12px] font-semibold text-warning-700">
                    Se agrega por encargo
                  </span>
                )
                return (
                  <li
                    key={r.variantId}
                    id={`${uid}-opt-${i}`}
                    role="option"
                    aria-selected={i === act}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(r)}
                    className={`res flex min-h-14 cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 transition-colors duration-fast ${
                      i === act ? 'bg-primary-50' : 'hover:bg-primary-50/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-semibold text-text">{lineName(r)}</p>
                      <p className="break-all font-mono text-[12px] text-text-muted">
                        {r.code}
                        <span className={`font-sans font-semibold md:hidden ${s.cls}`}> · {s.text}</span>
                      </p>
                      {tag && <p className="mt-1 md:hidden">{tag}</p>}
                    </div>
                    {tag && <span className="hidden md:inline">{tag}</span>}
                    <span className={`hidden text-[13px] font-semibold tabular-nums md:inline ${s.cls}`}>{s.text}</span>
                    <span className="res-add text-body-sm font-bold tabular-nums text-text">{formatMoney(r.price)}</span>
                  </li>
                )
              })}
              {shown.length === 0 && (
                <li role="presentation" className="px-3 py-3 text-body-sm text-text-muted">
                  {searching ? 'Buscando…' : `Sin resultados para «${term}». Revisá el código.`}
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
