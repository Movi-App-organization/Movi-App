import { Package, SearchX } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { ROLES } from '../auth/types'
import { useAuth } from '../auth/useAuth'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Button } from '../components/ui/Button'
import { PlusButton } from '../components/ui/PlusButton'
import { Reveal } from '../components/ui/Reveal'
import { Skeleton } from '../components/ui/Skeleton'
import { ProductCard } from '../features/products/ProductCard'
import { ProductsFilters } from '../features/products/ProductsFilters'
import { ProductsHeader } from '../features/products/ProductsHeader'
import { ProductsTable } from '../features/products/ProductsTable'
import { useCategories } from '../hooks/useCategories'
import { useInfiniteScroll } from '../hooks/useInfiniteScroll'
import { useProducts } from '../hooks/useProducts'
import { getErrorMessage } from '../lib/errorMessage'
import type { ProductFilters } from '../types/products'

function readFilters(params: URLSearchParams, isAdmin: boolean): ProductFilters {
  const stock = params.get('stock')
  return {
    q: params.get('q') ?? '',
    categoryId: params.get('categoria') || null,
    // "agotado" era el nombre viejo del filtro: se sigue aceptando por si queda algún enlace.
    stock: stock === 'out' || stock === 'agotado' ? 'out' : stock === 'inactive' && isAdmin ? 'inactive' : null,
  }
}

export function ProductsPage() {
  const [params, setParams] = useSearchParams()
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  const filters = readFilters(params, isAdmin)
  const list = useProducts(filters)
  const { items, total, totals, isLoading, error, refetch } = list
  const cats = useCategories()
  const more = useInfiniteScroll(() => void list.fetchNextPage(), list.hasNextPage && !list.isFetchingNextPage && !list.isFetchNextPageError)

  const hasFilters = filters.q !== '' || filters.categoryId !== null || filters.stock !== null

  // Los filtros viven en la URL (?q=&categoria=&stock=).
  const onChange = (next: Partial<ProductFilters>) => {
    const merged = { ...filters, ...next }
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        const set = (key: string, value: string | null) => (value ? p.set(key, value) : p.delete(key))
        set('q', merged.q)
        set('categoria', merged.categoryId)
        set('stock', merged.stock)
        return p
      },
      { replace: true },
    )
  }

  // Sin productos: el negocio no tiene ninguno (totals no depende de los filtros).
  // Sin resultados: hay productos, pero ninguno cumple los filtros activos.
  // `totals` cuenta solo los activos: el filtro Inactivos puede tener resultados con totals en 0.
  const inactive = filters.stock === 'inactive'
  const noProducts = !!items && !!totals && !inactive && totals.products === 0
  const noInactive = inactive && items?.length === 0 && filters.q === '' && filters.categoryId === null
  const noMatches = !!items && !!totals && !noProducts && !noInactive && items.length === 0

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <Reveal index={0}>
        <ProductsHeader totals={totals} filters={filters} />
      </Reveal>

      {error ? (
        <Card>
          <ErrorState description={getErrorMessage(error, 'Revisá tu conexión e intentá de nuevo.')} onRetry={refetch} />
        </Card>
      ) : (
        <>
          {(!noProducts || isAdmin) && (
            <Reveal index={1}>
              <ProductsFilters
                filters={filters}
                categories={cats.isLoading ? null : cats.categories}
                categoriesError={!!cats.error}
                onRetryCategories={() => void cats.refetch()}
                onChange={onChange}
                showInactive={isAdmin}
              />
            </Reveal>
          )}

          <Reveal index={2}>
            <Card className="overflow-hidden">
              {isLoading && (
                <div className="flex flex-col gap-3 p-4" aria-busy="true">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} className="h-14" />
                  ))}
                </div>
              )}

              {noProducts && (
                <EmptyState
                  icon={Package}
                  title="No hay productos"
                  description={
                    isAdmin
                      ? 'Registrá el primero para empezar a controlar el stock y vender.'
                      : 'Todavía no hay productos cargados.'
                  }
                  action={
                    isAdmin ? (
                      <PlusButton to="/productos/nuevo" className="mt-2 inline-flex h-12 px-5 text-body md:h-11 md:text-body-sm">
                        Registrar producto
                      </PlusButton>
                    ) : undefined
                  }
                />
              )}

              {noInactive && <EmptyState icon={Package} title="No hay productos dados de baja" />}

              {noMatches && (
                <EmptyState
                  icon={SearchX}
                  title="No hay productos con estos filtros"
                  description="Probá con otra búsqueda, categoría o estado de stock."
                  action={
                    hasFilters ? (
                      <Button
                        variant="secondary"
                        className="mt-2"
                        onClick={() => onChange({ q: '', categoryId: null, stock: null })}
                      >
                        Limpiar filtros
                      </Button>
                    ) : undefined
                  }
                />
              )}

              {items && items.length > 0 && (
                <>
                  <ProductsTable items={items} />
                  <div className="flex flex-col gap-2.5 bg-app p-3.5 md:hidden">
                    {items.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                  {/* Centinela: al entrar en pantalla pide la página siguiente. */}
                  <div ref={more} aria-hidden className="h-px" />
                  {list.isFetchingNextPage && (
                    <div className="flex flex-col gap-3 p-4" aria-busy="true">
                      <Skeleton className="h-14" />
                      <Skeleton className="h-14" />
                    </div>
                  )}
                  {list.isFetchNextPageError && (
                    <div role="alert" className="flex flex-wrap items-center justify-center gap-3 px-4 py-4 text-body-sm text-danger-700">
                      {getErrorMessage(list.error, 'No pudimos cargar más productos.')}
                      <Button variant="secondary" onClick={() => void list.fetchNextPage()}>
                        Reintentar
                      </Button>
                    </div>
                  )}
                  <div className="hidden items-center justify-between px-4 py-3 text-body-sm text-text-muted md:flex">
                    <span className="tabular-nums">
                      Mostrando {items.length} de {total}
                    </span>
                    <span>Ordenado por nombre</span>
                  </div>
                </>
              )}
            </Card>
          </Reveal>
        </>
      )}
    </div>
  )
}
