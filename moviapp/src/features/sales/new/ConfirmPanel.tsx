import { Check } from 'lucide-react'
import { Button } from '../../../components/ui/Button'

export type Failure = 'none' | 'generic' | 'stock' | 'total'
export type Block = { text: string; danger: boolean } | null

/** Etiqueta naranja previa ("Queda pendiente"), Confirmar (con ayuda si falta algo) y atajos. */
export function ConfirmPanel({
  pendingLabel,
  block,
  failure,
  message,
  saving,
  desktop,
  onConfirm,
}: {
  pendingLabel: string | null
  block: Block
  failure: Failure
  /** Texto de los errores `generic` y `total`. */
  message: string
  saving: boolean
  desktop: boolean
  onConfirm: () => void
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {pendingLabel && (
        <div className="step-in flex items-center justify-between gap-3 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-[13px] text-warning-700">
          <span className="font-semibold">{desktop ? 'La venta queda pendiente' : 'Queda pendiente'}</span>
          <span className="text-right font-bold tabular-nums">{pendingLabel}</span>
        </div>
      )}
      {failure !== 'none' && (
        <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-[13px] font-medium text-danger-700">
          {failure === 'stock' ? 'El stock cambió y no alcanza. Revisá las filas marcadas en rojo.' : message}
        </p>
      )}
      <Button
        variant="confirm"
        size="lg"
        loading={saving}
        aria-disabled={block !== null}
        onClick={onConfirm}
        icon={<Check className="h-5 w-5" strokeWidth={2.4} aria-hidden />}
        className="cta-up w-full bg-success-700 hover:bg-success-800 aria-disabled:!bg-ink-200 aria-disabled:!text-text-muted aria-disabled:shadow-none md:h-12 md:text-body"
      >
        Confirmar venta
      </Button>
      {block && <p className={`text-center text-[12.5px] ${block.danger ? 'text-danger-700' : 'text-text-muted'}`}>{block.text}</p>}
      {desktop && (
        <p className="text-center text-[12px] text-text-muted">
          Atajo: <strong>F2</strong> confirma · <strong>Esc</strong> limpia el buscador
        </p>
      )}
    </div>
  )
}
