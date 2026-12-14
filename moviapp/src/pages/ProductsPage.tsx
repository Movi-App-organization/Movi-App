import { Package, SearchX } from 'lucide-react'
import { useSearchParams } from 'react-router'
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
import { useProducts } from '../hooks/useProducts'
import type { ProductFilters } from '../types/products'

function readFilters(params: URLSearchParams): ProductFilters {
  const stock = params.get('stock')
  return {
    q: params.get('q') ?? '',
    category: params.get('categoria') || null,
    stock: stock === 'bajo' || stock === 'agotado' ? stock : null,
  }
}

export function ProductsPage() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const { data, isLoading, error, refetch } = useProducts(filters)

  const hasFilters = filters.q !== '' || filters.category !== null || filters.stock !== null

  // Los filtros viven en la URL (?q=&categoria=&stock=).
  const onChange = (next: Partial<ProductFilters>) => {
    const merged = { ...filters, ...next }
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        const set = (key: string, value: string | null) => (value ? p.set(key, value) : p.delete(key))
        set('q', merged.q)
        set('categoria', merged.category)
        set('stock', merged.stock)
        return p
      },
      { replace: true },
    )
  }

  // Sin productos: el negocio no tiene ninguno (totals no depende de los filtros).
  // Sin resultados: hay productos, pero ninguno cumple los filtros activos.
  const noProducts = !!data && data.totals.products === 0
  const noMatches = !!data && data.totals.products > 0 && data.items.length === 0

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <Reveal index={0}>
        <ProductsHeader totals={data?.totals} />
      </Reveal>

      {error ? (
        <Card>
          <ErrorState onRetry={refetch} />
        </Card>
      ) : (
        <>
          {!noProducts && (
            <Reveal index={1}>
              <ProductsFilters filters={filters} categories={data?.categories ?? null} onChange={onChange} />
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
                  description="Registrá el primero para empezar a controlar el stock y vender."
                  action={
                    <PlusButton to="/productos/nuevo" className="mt-2 inline-flex h-12 px-5 text-body md:h-11 md:text-body-sm">
                      Registrar producto
                    </PlusButton>
                  }
                />
              )}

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
                        onClick={() => onChange({ q: '', category: null, stock: null })}
                      >
                        Limpiar filtros
                      </Button>
                    ) : undefined
                  }
                />
              )}

              {data && data.items.length > 0 && (
                <>
                  <ProductsTable items={data.items} />
                  <div className="flex flex-col gap-2.5 bg-app p-3.5 md:hidden">
                    {data.items.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                  <div className="hidden items-center justify-between px-4 py-3 text-body-sm text-text-muted md:flex">
                    <span className="tabular-nums">
                      Mostrando {data.items.length} de {data.totals.products}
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
