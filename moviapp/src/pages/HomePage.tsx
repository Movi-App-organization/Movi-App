import { QuickActions } from '../features/dashboard/QuickActions'
import { PendingSales } from '../features/dashboard/PendingSales'
import { RecentMovements } from '../features/dashboard/RecentMovements'
import { SummaryCards } from '../features/dashboard/SummaryCards'
import { useDashboard } from '../hooks/useDashboard'
import { ErrorState } from '../components/ui/ErrorState'
import { Card } from '../components/ui/Card'

export function HomePage() {
  const { data, isLoading, error, refetch } = useDashboard()

  if (error) {
    return (
      <Card>
        <ErrorState onRetry={refetch} />
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <SummaryCards data={data} index={0} />
      <QuickActions index={1} />
      {/* En desktop, Pendientes y Movimientos van en 2 columnas para entrar sin scroll */}
      <div className="grid items-start gap-4 md:grid-cols-[repeat(auto-fit,minmax(380px,1fr))] md:gap-6">
        <PendingSales
          sales={data?.pendingSales ?? null}
          isLoading={isLoading}
          index={2}
        />
        <RecentMovements
          movements={data?.recentMovements ?? null}
          isLoading={isLoading}
          index={3}
        />
      </div>
    </div>
  )
}
