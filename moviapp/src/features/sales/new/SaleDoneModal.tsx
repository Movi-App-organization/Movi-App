import { DoneModal } from '../../../components/ui/DoneModal'
import type { SaleReceipt } from '../../../types/sales'
import { formatMoney } from '../../../utils/format'

function when(iso: string) {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** "Venta confirmada": número, cliente, etiqueta de estado, ítems, cobrado y total. */
export function SaleDoneModal({ receipt, onNew }: { receipt: SaleReceipt; onNew: () => void }) {
  const { result, pendingLabel } = receipt
  return (
    <DoneModal
      title="Venta confirmada"
      subtitle={
        <p className="text-[13px] tabular-nums text-text-muted">
          <span className="font-mono font-semibold text-text">{result.number}</span> · {when(result.createdAt)} · {receipt.customerName}
        </p>
      }
      badge={
        <span
          className={`inline-flex h-7 items-center rounded-pill px-3 text-[13px] font-bold tabular-nums ${
            pendingLabel ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700'
          }`}
        >
          {pendingLabel ?? 'Pagada y entregada'}
        </span>
      }
      historyId={result.id}
      newLabel="Nueva venta"
      onNew={onNew}
    >
      {receipt.lines.map((l, i) => (
        <div key={i} className="flex justify-between gap-3">
          <span>
            {l.quantity} × {l.name}
          </span>
          <span className="shrink-0 whitespace-nowrap tabular-nums">{formatMoney(l.total)}</span>
        </div>
      ))}
      <div className="mt-1 flex justify-between border-t border-border pt-2">
        <span className="text-text-muted">Cobrado</span>
        <span className="font-semibold tabular-nums">{formatMoney(receipt.paid)}</span>
      </div>
      <div className="flex justify-between">
        <span className="font-semibold">Total</span>
        <span className="font-extrabold tabular-nums">{formatMoney(receipt.total)}</span>
      </div>
    </DoneModal>
  )
}
