import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Card } from '../../components/ui/Card'
import { Reveal } from '../../components/ui/Reveal'
import { Skeleton } from '../../components/ui/Skeleton'
import type { Dashboard } from '../../types/dashboard'
import { formatDateTitle, formatMoney } from '../../utils/format'

type Stat = {
  key: string
  label: string
  shortLabel?: string
  value: string
  empty: boolean
  note: string
  to: string
}

function buildStats(d: Dashboard): Stat[] {
  return [
    { key: 'sold', label: 'Vendido hoy', value: formatMoney(d.soldToday), empty: d.soldToday === 0, note: 'No hay ventas hoy', to: '/movimientos' },
    { key: 'sales', label: 'Ventas de hoy', value: String(d.salesToday), empty: d.salesToday === 0, note: 'No hay ventas hoy', to: '/movimientos' },
    { key: 'pending', label: 'Ventas pendientes', value: String(d.pendingCount), empty: d.pendingCount === 0, note: 'No hay ventas pendientes', to: '/movimientos?tipo=pending' },
    { key: 'out', label: 'Variantes sin stock', shortLabel: 'Sin stock', value: String(d.outOfStockCount), empty: d.outOfStockCount === 0, note: 'Todo con stock', to: '/productos?stock=out' },
  ]
}

export function SummaryCards({ data, index = 0 }: { data: Dashboard | null; index?: number }) {
  const stats = data ? buildStats(data) : null

  return (
    <Reveal as="section" index={index} aria-labelledby="resumen-titulo">
      <Card className="flex flex-col gap-3 p-3.5 md:gap-4 md:px-6 md:py-[22px]">
        <div>
          <p className="text-caption font-semibold text-text-muted md:text-body-sm">Resumen del día</p>
          <h1
            id="resumen-titulo"
            className="mt-0.5 text-[20px] font-bold tracking-[-0.02em] text-text md:text-h1"
          >
            {formatDateTitle(new Date())}
          </h1>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
          {stats
            ? stats.map((s) => (
                <Link
                  key={s.key}
                  to={s.to}
                  className={`lift flex min-h-[68px] flex-col gap-0.5 rounded-xl border px-3 py-2.5 md:min-h-0 md:gap-1.5 md:p-4 ${
                    s.key === 'sold' ? 'border-primary-600 bg-primary-600 text-on-action' : 'border-border bg-app text-text'
                  }`}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span className="text-caption font-medium opacity-75 md:text-body-sm">
                      {s.shortLabel && <span className="md:hidden">{s.shortLabel}</span>}
                      <span className={s.shortLabel ? 'hidden md:inline' : ''}>{s.label}</span>
                    </span>
                    <ChevronRight className="arrow h-3.5 w-3.5 shrink-0 opacity-75 md:h-4 md:w-4" aria-hidden />
                  </span>
                  <span className="text-[20px] font-extrabold tracking-[-0.02em] tabular-nums md:text-[30px] md:tracking-[-0.03em]">
                    {s.value}
                  </span>
                  {s.empty && <span className="text-[11.5px] opacity-75 md:text-[12.5px]">{s.note}</span>}
                </Link>
              ))
            : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[68px] rounded-xl md:h-[104px]" />)}
        </div>
      </Card>
    </Reveal>
  )
}
