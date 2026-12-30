import { Clock, SearchX } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { ROLES } from '../auth/types'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Reveal } from '../components/ui/Reveal'
import { Skeleton } from '../components/ui/Skeleton'
import { applyFilterChange, countActive, readFilters, withDates, writeFilters } from '../features/movements/filters'
import { FiltersSheet } from '../features/movements/FiltersSheet'
import { MovementCards } from '../features/movements/MovementCards'
import { MovementsFilters } from '../features/movements/MovementsFilters'
import { MovementsHeader } from '../features/movements/MovementsHeader'
import { MovementsTable } from '../features/movements/MovementsTable'
import { PeriodSummary } from '../features/movements/PeriodSummary'
import { useInfiniteScroll } from '../hooks/useInfiniteScroll'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useMovements } from '../hooks/useMovements'
import { useMovementUsers } from '../hooks/useMovementUsers'
import { useProduct } from '../hooks/useProduct'
import type { MovementFilters } from '../types/movements'
import { groupByDay } from '../utils/dateRange'

export function MovementsPage() {
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  const isDesktop = useIsDesktop()
  const [params, setParams] = useSearchParams()
  const [sheetOpen, setSheetOpen] = useState(false)

  const filters = readFilters(params, isAdmin)
  const { params: resolvedParams, data, total, periodTotal, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useMovements(filters)
  // El filtro de usuario es solo del admin; sin usuarios que elegir no se muestra.
  const { data: users } = useMovementUsers(isAdmin)
  const { data: filteredProduct } = useProduct(filters.productId ?? undefined)
  const showUser = isAdmin && users.length > 0

  // Los filtros viven en la URL. Siempre se parte de la URL actual (no del render) para no pisar cambios.
  const update = useCallback(
    (next: Partial<MovementFilters>) => {
      setParams((prev) => writeFilters(prev, applyFilterChange(readFilters(prev, isAdmin), next)), { replace: true })
    },
    [setParams, isAdmin],
  )
  const onSearch = useCallback((q: string) => update({ q }), [update])
  const onDates = (next: { from?: string; to?: string }) => update(withDates(filters, next))
  const clearAll = () => {
    setParams(new URLSearchParams(), { replace: true })
    setSheetOpen(false)
  }

  const active = countActive(filters)
  const items = data ?? []
  const groups = groupByDay(items)
  const count = total ?? items.length
  // Sin datos: nada cargado y ningún filtro tocado (el rango por defecto no cuenta). Sin resultados: hay filtros.
  const noMovements = !isLoading && !error && items.length === 0 && active === 0
  const noResults = !isLoading && !error && items.length === 0 && active > 0

  const sentinel = useInfiniteScroll(() => void fetchNextPage(), !!hasNextPage && !isFetchingNextPage)

  return (
    <div className="flex flex-col gap-4">
      <Reveal index={0}>
        <MovementsHeader
          q={filters.q}
          activeCount={active}
          onSearch={onSearch}
          onOpenFilters={() => setSheetOpen(true)}
          exportParams={resolvedParams}
        />
      </Reveal>

      <Reveal index={1}>
        <MovementsFilters filters={filters} users={users} showUser={showUser} isAdmin={isAdmin} onChange={update} onDates={onDates} />
      </Reveal>

      {filters.productId && (
        <div className="flex items-center gap-2 text-body-sm text-ink-600">
          <span>
            Movimientos del producto <strong className="text-text">{filteredProduct?.name ?? `#${filters.productId}`}</strong>
          </span>
          <button type="button" className="font-semibold text-primary-700 hover:underline" onClick={() => update({ productId: null })}>
            Quitar filtro
          </button>
        </div>
      )}

      {filters.money && periodTotal !== undefined && <PeriodSummary money={filters.money} total={periodTotal} />}
      {filters.excludeExchange && (
        <p className="text-body-sm text-ink-600">No incluye las ventas de reemplazo de un cambio.</p>
      )}
      {(filters.money || filters.excludeExchange) && (
        <button type="button" className="self-start text-body-sm font-semibold text-primary-700 hover:underline" onClick={() => update({ type: 'all' })}>
          Quitar filtro
        </button>
      )}

      <Reveal index={2}>
        {error ? (
          <Card>
            <ErrorState onRetry={refetch} />
          </Card>
        ) : (
          <div className="md:overflow-hidden md:rounded-card md:border md:border-border md:bg-surface md:shadow-sh-1">
            {isLoading && (
              <div className="flex flex-col gap-3 py-2 md:p-4" aria-busy="true" aria-label="Cargando movimientos">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-[68px] md:h-12" />
                ))}
              </div>
            )}

            {noMovements && (
              <EmptyState
                icon={Clock}
                title="Todavía no hay movimientos"
                description="Cada venta, compra, egreso, devolución o cambio de producto va a aparecer acá."
              />
            )}

            {noResults && (
              <EmptyState
                icon={SearchX}
                title="Sin resultados"
                description={
                  filters.q.trim() ? `No hay movimientos con esos filtros para «${filters.q.trim()}».` : 'No hay movimientos con esos filtros.'
                }
                action={
                  <Button variant="secondary" className="mt-1" onClick={clearAll}>
                    Limpiar filtros
                  </Button>
                }
              />
            )}

            {items.length > 0 && (
              <>
                <MovementsTable groups={groups} />
                <MovementCards groups={groups} />
                {isFetchingNextPage && (
                  <div className="flex flex-col gap-2.5 py-3 md:p-4" aria-busy="true">
                    <Skeleton className="h-[68px] md:h-10" />
                    <Skeleton className="h-[68px] md:h-10" />
                  </div>
                )}
                <div ref={sentinel} aria-hidden className="h-px" />
                <div className="hidden items-center justify-between border-t border-ink-100 px-4 py-3 text-body-sm text-text-muted md:flex">
                  <span className="tabular-nums">{count === 1 ? '1 movimiento' : `${count} movimientos`}</span>
                  <span>{hasNextPage ? 'Los más antiguos se cargan al bajar' : 'No hay más movimientos'}</span>
                </div>
              </>
            )}
          </div>
        )}
      </Reveal>

      {sheetOpen && !isDesktop && (
        <FiltersSheet
          filters={filters}
          users={users}
          showUser={showUser}
          total={total}
          onChange={update}
          onDates={onDates}
          onClear={clearAll}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  )
}
