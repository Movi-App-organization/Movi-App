import { useRef } from 'react'
import { Link } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { useDialogA11y } from '../../../hooks/useDialogA11y'
import type { SaleReceipt } from '../../../types/sales'
import { formatMoney } from '../../../utils/format'
import { SuccessMark } from '../../products/form/SuccessMark'

const noop = () => {}

function when(iso: string) {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** "Venta confirmada": número, cliente, etiqueta de estado, ítems, cobrado y total. */
export function SaleDoneModal({ receipt, onNew }: { receipt: SaleReceipt; onNew: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogA11y(ref, noop)
  const { result, pendingLabel } = receipt
  return (
    <div ref={ref} className="fixed inset-0 z-50 flex flex-col justify-end md:items-center md:justify-center">
      <div className="scrim-in absolute inset-0 bg-ink-900/40" aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby="sale-ok"
        className="sheet-in md:pop-in relative flex max-h-[92dvh] w-full flex-col items-center gap-3 overflow-y-auto rounded-t-[22px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-3 text-center outline-none md:max-w-md md:rounded-2xl md:p-7 md:shadow-sh-3"
      >
        <SuccessMark size={64} />
        <div>
          <p id="sale-ok" className="text-h2 font-bold text-text">
            Venta confirmada
          </p>
          <p className="text-[13px] tabular-nums text-text-muted">
            <span className="font-mono font-semibold text-text">{result.number}</span> · {when(result.createdAt)} · {receipt.customerName}
          </p>
        </div>
        <span
          className={`inline-flex h-7 items-center rounded-pill px-3 text-[13px] font-bold tabular-nums ${
            pendingLabel ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700'
          }`}
        >
          {pendingLabel ?? 'Pagada y entregada'}
        </span>
        <div className="flex w-full flex-col gap-1.5 rounded-xl bg-ink-50 p-3.5 text-left text-body-sm">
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
        </div>
        <div className="mt-1 flex w-full flex-col gap-2 md:flex-row-reverse">
          <Button size="lg" className="md:h-10 md:flex-1" onClick={onNew}>
            Nueva venta
          </Button>
          <Link
            to={`/movimientos/${result.id}`}
            className="inline-flex h-12 items-center md:flex-1 justify-center rounded-control border border-border bg-surface px-4 text-body font-medium text-text transition-colors duration-fast hover:bg-ink-50 md:h-10"
          >
            Ver en historial
          </Link>
        </div>
      </div>
    </div>
  )
}
