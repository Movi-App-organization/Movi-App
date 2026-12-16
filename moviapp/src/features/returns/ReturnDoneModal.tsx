import { DoneModal } from '../../components/ui/DoneModal'
import type { ReturnResult } from '../../types/returns'

export type ReturnReceipt = {
  result: ReturnResult
  saleNumber: string
  exchange: boolean
  lines: { label: string; value: string }[]
}

/** "Devolución registrada" / "Cambio registrado": D-XXXX, venta de origen y de reemplazo, y los montos. */
export function ReturnDoneModal({ receipt, onNew }: { receipt: ReturnReceipt; onNew: () => void }) {
  const { result } = receipt
  return (
    <DoneModal
      title={receipt.exchange ? 'Cambio registrado' : 'Devolución registrada'}
      subtitle={
        <p className="text-[13px] text-text-muted">
          <span className="font-mono font-semibold text-text">{result.number}</span> sobre {receipt.saleNumber}
          {result.replacementSaleNumber && <> · venta de reemplazo {result.replacementSaleNumber}</>}
        </p>
      }
      historyId={result.id}
      newLabel="Otra devolución"
      onNew={onNew}
    >
      {receipt.lines.map((l) => (
        <div key={l.label} className="flex justify-between gap-3">
          <span>{l.label}</span>
          <span className="shrink-0 whitespace-nowrap tabular-nums">{l.value}</span>
        </div>
      ))}
    </DoneModal>
  )
}
