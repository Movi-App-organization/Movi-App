import { useRef } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import type { ReturnResult } from '../../types/returns'
import { SuccessMark } from '../products/form/SuccessMark'

export type ReturnReceipt = {
  result: ReturnResult
  saleNumber: string
  exchange: boolean
  lines: { label: string; value: string }[]
}

const noop = () => {}

/** "Devolución registrada" / "Cambio registrado": D-XXXX, venta de origen y de reemplazo, y los montos. */
export function ReturnDoneModal({ receipt, onNew }: { receipt: ReturnReceipt; onNew: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogA11y(ref, noop)
  const { result } = receipt
  return (
    <div ref={ref} className="fixed inset-0 z-50 flex flex-col justify-end md:items-center md:justify-center">
      <div className="scrim-in absolute inset-0 bg-ink-900/40" aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby="ret-ok"
        className="sheet-in md:pop-in relative flex max-h-[92dvh] w-full flex-col items-center gap-3 overflow-y-auto rounded-t-[22px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-3 text-center outline-none md:max-w-md md:rounded-2xl md:p-7 md:shadow-sh-3"
      >
        <SuccessMark size={64} />
        <div>
          <p id="ret-ok" className="text-h2 font-bold text-text">
            {receipt.exchange ? 'Cambio registrado' : 'Devolución registrada'}
          </p>
          <p className="text-[13px] text-text-muted">
            <span className="font-mono font-semibold text-text">{result.number}</span> sobre {receipt.saleNumber}
            {result.replacementSaleNumber && <> · venta de reemplazo {result.replacementSaleNumber}</>}
          </p>
        </div>
        <div className="flex w-full flex-col gap-1.5 rounded-xl bg-ink-50 p-3.5 text-left text-body-sm">
          {receipt.lines.map((l) => (
            <div key={l.label} className="flex justify-between gap-3">
              <span>{l.label}</span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">{l.value}</span>
            </div>
          ))}
        </div>
        <div className="mt-1 flex w-full flex-col gap-2 md:flex-row-reverse">
          <Button size="lg" className="md:h-10 md:flex-1" onClick={onNew}>
            Otra devolución
          </Button>
          <Link
            to={`/movimientos/${result.id}`}
            className="inline-flex h-12 items-center justify-center rounded-control border border-border bg-surface px-4 text-body font-medium text-text transition-colors duration-fast hover:bg-ink-50 md:h-10 md:flex-1"
          >
            Ver en historial
          </Link>
        </div>
      </div>
    </div>
  )
}

