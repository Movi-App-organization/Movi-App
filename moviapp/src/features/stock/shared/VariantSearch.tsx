import { Loader2, Plus, Search } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useVariantSearch } from '../../../hooks/useVariantSearch'
import { searchVariants } from '../../../services/stock-service'
import type { VariantResult } from '../../../types/stock'
import { lineName } from './stockLines'

const DEBOUNCE_MS = 250

/**
 * Buscador de variantes (combobox). Debounce de 250 ms, flechas/Enter/Escape y lector de código
 * de barras: un código exacto + Enter agrega directo, sin abrir el desplegable.
 */
export function VariantSearch({
  actionLabel,
  stockLabel,
  placeholder,
  initialQuery = '',
  iconClassName = 'text-primary-600',
  onPick,
  createLink,
}: {
  actionLabel: 'Sumar' | 'Agregar'
  stockLabel: 'Stock' | 'Disponible'
  placeholder: string
  initialQuery?: string
  iconClassName?: string
  onPick: (v: VariantResult) => void
  /** "¿No está? Crealo sin salir de la compra" (solo Ingreso). */
  createLink?: ReactNode
}) {
  const uid = useId()
  const listId = `${uid}-list`
  const qc = useQueryClient()
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState(initialQuery)
  const [open, setOpen] = useState(initialQuery !== '')
  const [active, setActive] = useState(-1)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState(false)

  const debounced = useDebouncedValue(query, DEBOUNCE_MS)
  const term = query.trim()
  const { results, isFetching, isError, refetch } = useVariantSearch(debounced)
  // "Escribiendo": todavía no se cumplió el debounce o la consulta está en curso.
  const searching = term !== '' && (debounced.trim() !== term || isFetching)
  const shown = debounced.trim() === term ? results : []
  const showPanel = open && term !== ''
  const act = active < shown.length ? active : -1

  const pick = (v: VariantResult) => {
    onPick(v)
    setQuery('')
    setOpen(false)
    setActive(-1)
    inputRef.current?.focus()
  }

  const submitCode = async () => {
    setScanning(true)
    setScanError(false)
    try {
      const found = await qc.fetchQuery({
        queryKey: ['variants', term],
        queryFn: () => searchVariants(term),
        staleTime: 0,
      })
      const exact = found.find((v) => v.code.toLowerCase() === term.toLowerCase())
      if (exact) pick(exact)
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
      else if (term) void submitCode()
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation()
      setOpen(false)
      setActive(-1)
    }
  }

  const err = isError || scanError

  return (
    <div
      ref={boxRef}
      className="relative"
      onBlur={(e) => {
        if (!boxRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <Search className={`pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 ${iconClassName}`} aria-hidden />
      <label htmlFor={`${uid}-q`} className="sr-only">
        Buscar producto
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
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(-1)
          setOpen(true)
          setScanError(false)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={`h-12 w-full rounded-xl border bg-surface pl-11 pr-11 text-[15px] text-text transition-[border-color,box-shadow] duration-fast placeholder:text-text-muted focus:outline-none ${
          open && term ? 'border-primary-600 shadow-[0_0_0_3px_var(--color-primary-100)]' : 'border-border hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)]'
        }`}
      />
      {(searching || scanning) && (
        <Loader2 className="absolute right-3.5 top-3.5 h-5 w-5 animate-spin text-text-muted" aria-hidden />
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {showPanel && !searching && !err ? (shown.length ? `${shown.length} resultados` : 'Sin resultados') : ''}
      </p>

      {showPanel && (
        <div className="drop absolute inset-x-0 top-[54px] z-30 rounded-card border border-border bg-surface p-1.5 shadow-[0_8px_24px_rgb(15_23_42/0.12)]">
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
            <ul id={listId} role="listbox" aria-label="Resultados" className="m-0 list-none p-0">
              {shown.map((r, i) => (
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
                    <p className="break-all font-mono text-[12px] text-text-muted md:hidden">
                      {r.code} · {stockLabel} {r.stock}
                    </p>
                    <p className="hidden font-mono text-[12px] text-text-muted md:block">{r.code}</p>
                  </div>
                  <span className="hidden text-[13px] tabular-nums text-text-muted md:inline">
                    {stockLabel} {r.stock}
                  </span>
                  <span className="res-add text-[13px] font-semibold text-primary-700">{actionLabel}</span>
                </li>
              ))}
              {shown.length === 0 && (searching ? (
                <li role="presentation" className="px-3 py-3 text-body-sm text-text-muted">
                  Buscando…
                </li>
              ) : (
                <li role="presentation" className="px-3 py-3 text-body-sm text-text-muted">
                  No encontramos productos con ese código o referencia.
                </li>
              ))}
            </ul>
          )}
          {createLink && <div className="mt-1 border-t border-ink-100 pt-1">{createLink}</div>}
        </div>
      )}
    </div>
  )
}

export function CreateInlineLink({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="addc flex items-center gap-2.5 rounded-control px-3 py-2.5 text-body-sm font-semibold text-primary-700 no-underline"
    >
      <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
      ¿No está? Crealo sin salir de la compra
    </Link>
  )
}
