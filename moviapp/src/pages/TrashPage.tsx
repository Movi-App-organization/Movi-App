import { SearchX } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Reveal } from '../components/ui/Reveal'
import { Skeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/useToast'
import { hasTrashFilters, readTrashFilters, writeTrashFilters } from '../features/trash/filters'
import { RestoreDialog } from '../features/trash/RestoreDialog'
import { TrashEmpty } from '../features/trash/TrashEmpty'
import { TrashFilters } from '../features/trash/TrashFilters'
import { TrashHeader } from '../features/trash/TrashHeader'
import { VoidedCard } from '../features/trash/VoidedCard'
import { useInfiniteScroll } from '../hooks/useInfiniteScroll'
import { useVoided } from '../hooks/useVoided'
import type { TrashTypeFilter, VoidedMovement } from '../types/trash'
import { notRevertedText } from '../utils/not-reverted'
import type { NotReverted } from '../utils/not-reverted'

export function TrashPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [pick, setPick] = useState<VoidedMovement | null>(null)
  // Tarjetas recuperadas que se están yendo (animación de salida). La papelera se invalida en el hook.
  const [leaving, setLeaving] = useState<Set<string | number>>(new Set())

  const filters = readTrashFilters(params)
  const { data, total, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useVoided(filters)

  const update = useCallback(
    (next: Partial<typeof filters>) => {
      setParams((prev) => writeTrashFilters(prev, { ...readTrashFilters(prev), ...next }), { replace: true })
    },
    [setParams],
  )
  const onSearch = useCallback((q: string) => update({ q }), [update])
  const onType = (type: TrashTypeFilter) => update({ type })
  const clearAll = () => setParams(new URLSearchParams(), { replace: true })

  const items = data ?? []
  const stillLeaving = items.filter((i) => leaving.has(i.id)).length
  const remaining = Math.max(0, (total ?? items.length) - stillLeaving)
  const countLabel = data ? (remaining === 1 ? '1 movimiento anulado' : `${remaining} movimientos anulados`) : null
  const active = hasTrashFilters(filters)
  const empty = !isLoading && !error && items.length === 0

  const sentinel = useInfiniteScroll(() => void fetchNextPage(), !!hasNextPage && !isFetchingNextPage)

  const onRestored = (item: VoidedMovement, notReverted: NotReverted[]) => {
    setLeaving((prev) => new Set(prev).add(item.id))
    toast.show([`${item.ref} recuperado`, notRevertedText(notReverted)].filter(Boolean).join('. '), 'success', {
      action: { label: 'Ver', onClick: () => navigate(`/movimientos/${item.id}`) },
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Reveal index={0}>
        <TrashHeader q={filters.q} countLabel={countLabel} onSearch={onSearch} />
      </Reveal>

      <Reveal index={1}>
        <TrashFilters filters={filters} countLabel={countLabel} onChange={onType} />
      </Reveal>

      <Reveal index={2}>
        {error ? (
          <Card>
            <ErrorState onRetry={refetch} />
          </Card>
        ) : (
          <div className="flex flex-col gap-2.5 md:gap-2.5">
            {isLoading && (
              <div className="flex flex-col gap-2.5" aria-busy="true" aria-label="Cargando papelera">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-[200px] md:h-[84px]" />
                ))}
              </div>
            )}

            {empty && !active && <TrashEmpty />}

            {empty && active && (
              <Card>
                <EmptyState
                  icon={SearchX}
                  title="Sin resultados"
                  description="No hay anulados con esos filtros."
                  action={
                    <Button variant="secondary" className="mt-1" onClick={clearAll}>
                      Limpiar filtros
                    </Button>
                  }
                />
              </Card>
            )}


            {items.map((m) => (
              <VoidedCard key={m.id} item={m} leaving={leaving.has(m.id)} onRestore={() => setPick(m)} />
            ))}

            {isFetchingNextPage && <Skeleton className="h-[200px] md:h-[84px]" />}
            <div ref={sentinel} aria-hidden className="h-px" />
          </div>
        )}
      </Reveal>

      {pick && <RestoreDialog item={pick} refetch={refetch} onClose={() => setPick(null)} onRestored={onRestored} />}
    </div>
  )
}
