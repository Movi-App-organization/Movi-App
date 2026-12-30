import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Chip } from '../../components/ui/Chip'
import { Skeleton } from '../../components/ui/Skeleton'
import type { Category } from '../../types/product-form'
import type { ProductFilters } from '../../types/products'

const SEARCH_DEBOUNCE_MS = 300

const STOCK_CHIPS: { value: ProductFilters['stock']; label: string; dot?: string }[] = [
  { value: null, label: 'Todos', dot: 'text-text-muted' },
  { value: 'out', label: 'Sin stock', dot: 'text-danger-700' },
]

/** Solo aparece cuando se llegó con ese filtro (desde Inicio). */
const LOW_CHIP: (typeof STOCK_CHIPS)[number] = { value: 'low', label: 'Falta stock', dot: 'text-warning-700' }

/** Solo admin: los productos dados de baja. */
const INACTIVE_CHIP: (typeof STOCK_CHIPS)[number] = { value: 'inactive', label: 'Inactivos', dot: 'text-text-muted' }

export function ProductsFilters({
  filters,
  categories,
  categoriesError = false,
  onRetryCategories,
  onChange,
  showInactive = false,
}: {
  filters: ProductFilters
  /** null mientras carga */
  categories: Category[] | null
  categoriesError?: boolean
  onRetryCategories?: () => void
  onChange: (next: Partial<ProductFilters>) => void
  showInactive?: boolean
}) {
  // El texto se edita en local y se escribe en ?q= con debounce. Si la URL cambia por otro
  // motivo (Atrás, Limpiar filtros), el input la sigue.
  const [text, setText] = useState(filters.q)
  const [emitted, setEmitted] = useState(filters.q)
  const [seenQ, setSeenQ] = useState(filters.q)
  if (filters.q !== seenQ) {
    setSeenQ(filters.q)
    if (filters.q !== emitted) {
      setText(filters.q)
      setEmitted(filters.q)
    }
  }

  useEffect(() => {
    if (text === emitted) return
    const timer = setTimeout(() => {
      setEmitted(text)
      onChange({ q: text })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [text, emitted, onChange])

  return (
    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
      <div className="relative md:max-w-[420px] md:flex-1 md:basis-80">
        <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-text-muted md:top-3 md:h-[18px] md:w-[18px]" aria-hidden />
        <label htmlFor="productos-q" className="sr-only">
          Buscar productos
        </label>
        <input
          id="productos-q"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Buscá por código o referencia"
          className="h-[46px] w-full rounded-xl border border-border bg-surface pl-[42px] pr-3.5 text-base text-text transition-[border-color,box-shadow] duration-fast placeholder:text-text-muted hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)] focus:outline-none md:h-[42px] md:rounded-control md:text-body-sm"
        />
      </div>

      {/* Mobile: una sola fila con scroll horizontal (stock primero). Desktop: dos grupos. */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:contents md:overflow-visible md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div role="group" aria-label="Estado de stock" className="flex shrink-0 gap-2 md:order-3">
          {[...STOCK_CHIPS, ...(filters.stock === 'low' ? [LOW_CHIP] : []), ...(showInactive ? [INACTIVE_CHIP] : [])].map((c) => (
            <Chip
              key={c.label}
              pressed={filters.stock === c.value}
              dotClassName={c.dot}
              onClick={() => onChange({ stock: c.value })}
            >
              {c.label}
            </Chip>
          ))}
        </div>
        <span className="hidden h-6 w-px bg-border md:order-2 md:block" aria-hidden />
        <div role="group" aria-label="Categoría" className="flex shrink-0 gap-2 md:order-1 md:flex-wrap">
          {categoriesError ? (
            <button type="button" onClick={onRetryCategories} className="text-body-sm font-semibold text-danger-700 underline">
              No pudimos cargar las categorías. Reintentar
            </button>
          ) : categories ? (
            <>
              <Chip pressed={filters.categoryId === null} onClick={() => onChange({ categoryId: null })}>
                Todas
              </Chip>
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  pressed={filters.categoryId === String(c.id)}
                  onClick={() => onChange({ categoryId: String(c.id) })}
                >
                  {c.name}
                </Chip>
              ))}
            </>
          ) : (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-20 rounded-pill" />)
          )}
        </div>
      </div>
    </div>
  )
}
