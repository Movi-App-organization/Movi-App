import { ButtonLink } from '../../components/ui/Button'
import type { SaleSummary } from '../../types/returns'
import { saleStatusLabel } from './saleStatusLabel'

/** La venta no está activa, pagada y entregada: no admite devolución ni cambio. */
export function SaleNotSettledNotice({ sale }: { sale: Pick<SaleSummary, 'id' | 'number' | 'status' | 'paymentStatus' | 'deliveryStatus' | 'balance' | 'isBackorder'> }) {
  const state = sale.status === 'voided' ? 'Anulada' : saleStatusLabel(sale).text
  return (
    <div role="alert" className="step-in flex flex-wrap items-center gap-3 rounded-card border border-warning-200 bg-warning-50 px-3.5 py-3 md:flex-nowrap md:px-4">
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-bold text-warning-800">
          <span className="font-mono">{sale.number}</span> todavía no está saldada
        </p>
        <p className="text-[13px] text-warning-700">
          Está «{state}». Completá el cobro y la entrega, o anulá la venta. Elegí otra venta de la lista.
        </p>
      </div>
      <ButtonLink to={`/movimientos/${sale.id}`} variant="secondary" className="max-md:w-full">
        Ver venta
      </ButtonLink>
    </div>
  )
}
