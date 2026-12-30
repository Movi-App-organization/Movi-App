import { Wallet } from 'lucide-react'
import { Link } from 'react-router'
import type { UnpaidPurchase } from '../../types/dashboard'
import { formatDate, formatMoney } from '../../utils/format'
import { SectionCard } from './SectionCard'

export function UnpaidPurchases({
  purchases,
  total,
  error,
  onRetry,
  linkTo,
  index,
}: {
  /** null mientras carga */
  purchases: UnpaidPurchase[] | null
  total?: number
  error: unknown
  onRetry: () => void
  linkTo: string
  index: number
}) {
  return (
    <SectionCard
      id="compras-deuda-titulo"
      index={index}
      title="Compras con deuda"
      count={total}
      linkTo={linkTo}
      state={error ? 'error' : !purchases ? 'loading' : purchases.length === 0 ? 'empty' : 'data'}
      onRetry={onRetry}
      empty={{ icon: Wallet, title: 'No hay compras con deuda', description: 'Las compras sin pagar del todo aparecen acá.' }}
    >
      {purchases?.map((p) => (
        <Link
          key={p.id}
          to={`/movimientos/${p.id}`}
          className="row-link flex items-center gap-2.5 border-t border-ink-100 px-3.5 py-2.5 md:px-5 md:py-[13px]"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm font-semibold text-text">
              {p.supplierName ?? 'Sin proveedor'}{' '}
              <span className="font-mono text-[11.5px] font-medium text-text-muted md:text-[12.5px]">{p.ref}</span>
            </p>
            <p className="text-[12.5px] text-text-muted tabular-nums">{formatDate(p.createdAt)}</p>
          </div>
          <span className="shrink-0 text-body-sm font-bold text-text tabular-nums">{formatMoney(p.balance)}</span>
        </Link>
      ))}
    </SectionCard>
  )
}
