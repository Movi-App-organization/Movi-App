import { Button } from '../../../components/ui/Button'
import { Reveal } from '../../../components/ui/Reveal'
import type { StockMovementResult } from '../../../types/stock'
import { ConfirmedCard } from '../shared/ConfirmedCard'

type Props = {
  reasonLabel: string
  units: number
  block: { text: string; danger: boolean } | null
  confirmed: StockMovementResult | undefined
  saving: boolean
  failure: 'none' | 'error' | 'stock'
  /** Texto de `getErrorMessage` cuando `failure` es 'error'. */
  errorMessage: string
  onConfirm: () => void
  onCancel: () => void
}

const confirmClass =
  'cta-up w-full bg-success-700 hover:bg-success-800 disabled:!bg-ink-200 disabled:!text-text-muted disabled:opacity-100 md:h-12 md:text-body'

const failureBox = (f: Props['failure'], errorMessage: string) =>
  f === 'none' ? null : (
    <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-[13px] font-medium text-danger-700">
      {f === 'stock'
        ? 'El stock cambió y no alcanza. Revisá las filas marcadas en rojo.'
        : errorMessage}
    </p>
  )

function ConfirmButton({ block, saving, onConfirm }: Pick<Props, 'block' | 'saving' | 'onConfirm'>) {
  return (
    <Button variant="confirm" size="lg" className={confirmClass} disabled={block !== null} loading={saving} onClick={onConfirm}>
      Confirmar egreso
    </Button>
  )
}

const hint = (block: Props['block']) =>
  block && (
    <p className={`text-center text-[12.5px] ${block.danger ? 'text-danger-700' : 'text-text-muted'}`}>{block.text}</p>
  )

export function EgresoAside(p: Props) {
  return (
    <Reveal
      index={4}
      className="flex min-w-0 flex-[1_1_300px] flex-col gap-3.5 rounded-card border border-border bg-surface p-5 shadow-sh-1"
    >
      <h2 className="text-base font-bold text-text">Resumen</h2>
      <dl className="m-0 flex flex-col gap-3 text-body-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-text-muted">Motivo</dt>
          <dd className="m-0 text-right font-semibold">{p.reasonLabel}</dd>
        </div>
        <div className="flex items-center justify-between border-t border-ink-100 pt-3">
          <dt className="font-semibold">Unidades que salen</dt>
          <dd className="m-0 text-[22px] font-extrabold tabular-nums">−{p.units}</dd>
        </div>
      </dl>
      {p.confirmed ? (
        <ConfirmedCard noun="Egreso" sign="−" result={p.confirmed} />
      ) : (
        <>
          {failureBox(p.failure, p.errorMessage)}
          <ConfirmButton block={p.block} saving={p.saving} onConfirm={p.onConfirm} />
          {hint(p.block)}
          <Button variant="ghost" onClick={p.onCancel} disabled={p.saving} className="w-full text-ink-700 hover:bg-ink-100">
            Cancelar
          </Button>
        </>
      )}
    </Reveal>
  )
}

export function EgresoFooter(p: Props) {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2.5 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3">
      {p.confirmed ? (
        <ConfirmedCard noun="Egreso" sign="−" result={p.confirmed} compact />
      ) : (
        <>
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-ink-600">{p.reasonLabel}</span>
            <span className="text-[22px] font-extrabold tabular-nums">−{p.units} u.</span>
          </div>
          {failureBox(p.failure, p.errorMessage)}
          <ConfirmButton block={p.block} saving={p.saving} onConfirm={p.onConfirm} />
          {hint(p.block)}
        </>
      )}
    </footer>
  )
}
