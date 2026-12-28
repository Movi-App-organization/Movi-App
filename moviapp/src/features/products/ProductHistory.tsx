import { Link } from 'react-router'
import { exportProductHistory } from '../../services/products-service'
import type { ProductHistoryEntry } from '../../types/products'
import { formatWhen } from '../../utils/format'
import { getMovementView } from '../../utils/movements'
import { ExportButton } from '../export/ExportButton'

export function ProductHistory({
  productId,
  history,
  className = '',
}: {
  productId: number | string
  history: ProductHistoryEntry[]
  className?: string
}) {
  return (
    <section className={`flex flex-col gap-1 rounded-card border border-border bg-surface p-3.5 shadow-sh-1 md:p-[18px] ${className}`}>
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="hidden text-base font-bold text-text md:block">Historial del producto</h2>
        <div className="ml-auto flex items-center gap-4">
          <ExportButton label="Exportar historial" look="link" download={() => exportProductHistory(productId)} />
          <Link to={`/movimientos?producto=${productId}`} className="text-body-sm font-semibold text-primary-700 hover:underline">
            Ver todo
          </Link>
        </div>
      </div>

      {history.length === 0 ? (
        <p className="py-6 text-center text-body-sm text-text-muted">Este producto todavía no tiene movimientos.</p>
      ) : (
        <ol className="flex flex-col">
          {history.map((h) => {
            const view = getMovementView(h.type, h.status, h.productActive)
            return (
              <li key={h.id} className="group flex gap-3">
                <div className="flex flex-col items-center">
                  <span className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full ${view.tone}`}>
                    <view.icon className="h-[15px] w-[15px]" strokeWidth={2.2} aria-hidden />
                  </span>
                  <span className="min-h-3.5 w-0.5 flex-1 bg-ink-100 group-last:hidden" aria-hidden />
                </div>
                <Link to={`/movimientos/${h.id}`} className="flex-1 pb-3.5">
                  <p className="text-body-sm font-semibold text-text">
                    {view.title}{' '}
                    <span className="font-mono text-[11.5px] font-medium text-text-muted md:text-[12.5px]">{h.ref}</span>
                  </p>
                  <p className="text-[13px] text-ink-600">
                    {h.detail} · {h.userName}
                  </p>
                  <p className="mt-0.5 text-caption text-text-muted tabular-nums">{formatWhen(h.createdAt)}</p>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
