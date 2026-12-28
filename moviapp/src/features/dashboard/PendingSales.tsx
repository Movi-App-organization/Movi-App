import { ShoppingBag } from 'lucide-react'
import { Link } from 'react-router'
import type { PendingSale } from '../../types/dashboard'
import { formatDate } from '../../utils/format'
import { getPendingLabel, pendingItemsText } from '../../utils/sales'
import { SectionCard } from './SectionCard'

export function PendingSales({
  sales,
  isLoading,
  index = 2,
}: {
  sales: PendingSale[] | null
  isLoading: boolean
  index?: number
}) {
  const state = isLoading ? 'loading' : !sales || sales.length === 0 ? 'empty' : 'data'

  return (
    <SectionCard
      id="pendientes-titulo"
      index={index}
      title="Ventas pendientes"
      count={sales?.length}
      linkTo="/movimientos?tipo=pending"
      linkLabel="Ver todas"
      linkLabelShort="Ver todas"
      state={state}
      empty={{
        icon: ShoppingBag,
        title: 'No hay ventas pendientes',
        description: 'Las ventas sin cobrar o sin entregar aparecen acá.',
      }}
    >
      {sales?.map((sale) => {
        const label = getPendingLabel(sale)
        const missing = pendingItemsText(sale.pendingItems)
        return (
          <Link
            key={sale.id}
            to={`/movimientos/${sale.id}`}
            className="row-link flex items-center gap-2.5 border-t border-ink-100 px-3.5 py-2.5 first:border-t-0 md:gap-3.5 md:border-t-0 md:border-b md:px-5 md:py-[13px] md:last:border-b-0"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-body-sm font-semibold text-text">
                {sale.customerName}{' '}
                <span className="font-mono text-[11.5px] font-medium text-text-muted md:text-[12.5px]">{sale.ref}</span>
              </p>
              <p className="text-[12.5px] text-text-muted md:hidden">{formatDate(sale.createdAt)}</p>
              {missing && <p className="text-[12.5px] text-text-muted tabular-nums">{missing}</p>}
            </div>
            {label && (
              <span className="inline-flex h-6 shrink-0 items-center rounded-pill bg-warning-50 px-2.5 text-caption font-semibold text-warning-700 tabular-nums">
                {label}
              </span>
            )}
          </Link>
        )
      })}
    </SectionCard>
  )
}
