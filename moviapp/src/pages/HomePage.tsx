import { useSearchParams } from 'react-router'
import { ROLES } from '../auth/types'
import { useAuth } from '../auth/useAuth'
import { Card } from '../components/ui/Card'
import { ErrorState } from '../components/ui/ErrorState'
import { dashboardLinks } from '../features/dashboard/links'
import { PendingSales } from '../features/dashboard/PendingSales'
import { PeriodSelector } from '../features/dashboard/PeriodSelector'
import { QuickActions } from '../features/dashboard/QuickActions'
import { salesStats, stockStats } from '../features/dashboard/stats'
import { StatSection } from '../features/dashboard/StatSection'
import { StockShortageList } from '../features/dashboard/StockShortageList'
import { UnpaidPurchases } from '../features/dashboard/UnpaidPurchases'
import { useBusinessSettings } from '../hooks/useBusinessSettings'
import { useDashboard, useUnpaidPurchases } from '../hooks/useDashboard'
import { periodRange, periodRangeText, readPeriod } from '../utils/period'
import type { Period } from '../utils/period'

export function HomePage() {
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  const [params, setParams] = useSearchParams()
  const selected = isAdmin ? readPeriod(params) : 'today'
  const { data, period, isLoading, isRefreshing, error, refetch } = useDashboard(selected, isAdmin)
  const debts = useUnpaidPurchases(isAdmin)
  const { data: settings } = useBusinessSettings(isAdmin)
  // Los enlaces son del período de los números que se ven, no del recién elegido.
  const links = dashboardLinks(periodRange(period))

  const onPeriod = (next: Period) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next === 'today') p.delete('periodo')
        else p.set('periodo', next)
        return p
      },
      { replace: true },
    )

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <QuickActions index={0} />

      <header className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-text md:text-h1">Resumen</h1>
          <p aria-live="polite" className="mt-0.5 text-body-sm text-text-muted">
            {periodRangeText(selected)}
            {isRefreshing && <span className="ml-2 font-semibold text-primary-700">Actualizando…</span>}
          </p>
        </div>
        {isAdmin && <PeriodSelector period={selected} onChange={onPeriod} />}
      </header>

      {error ? (
        <Card>
          <ErrorState onRetry={refetch} />
        </Card>
      ) : (
        <div className={`flex flex-col gap-4 md:gap-6 ${isRefreshing ? 'opacity-60' : ''}`}>
          <StatSection
            id="ventas-titulo"
            title="Ventas"
            stats={data ? salesStats(data, links, isAdmin) : null}
            count={isAdmin ? 3 : 2}
            cols={isAdmin ? 'md:grid-cols-3' : 'md:grid-cols-2'}
          />
          {isAdmin && (
            <StatSection
              id="compras-titulo"
              title="Compras y stock"
              stats={data ? stockStats(data, links) : null}
              count={4}
              cols="md:grid-cols-4"
            />
          )}
          <div className={`grid items-start gap-4 md:gap-6 ${isAdmin ? 'xl:grid-cols-3' : ''}`}>
            <PendingSales
              sales={data?.current.pendingSales ?? null}
              total={data?.current.pendingCount}
              linkTo={links.pending}
              isLoading={isLoading}
              index={1}
            />
            {isAdmin && (
              <>
                <StockShortageList
                  shortage={data?.current.stockShortage ?? null}
                  threshold={settings?.lowStockThreshold}
                  linkTo={links.stockShortage}
                  isLoading={isLoading}
                  index={2}
                />
                <UnpaidPurchases
                  purchases={debts.items}
                  total={data?.current.purchaseDebt?.count}
                  error={debts.error}
                  onRetry={() => void debts.refetch()}
                  linkTo={links.purchaseDebt}
                  index={3}
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
