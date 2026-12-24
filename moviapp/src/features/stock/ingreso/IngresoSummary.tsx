import { Check } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Reveal } from '../../../components/ui/Reveal'
import type { StockMovementResult } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { ConfirmedCard } from '../shared/ConfirmedCard'
import type { InStep } from './stockIn'

type Props = {
  count: number
  newCount: number
  units: number
  step: InStep
  /** Mercadería. */
  goods: number
  /** Adicionales reales, sin ajustar. */
  extras: number
  /** Lo que queda sin pagar. */
  due: number
  onContinue: () => void
  onBack: () => void
  confirmed: StockMovementResult | undefined
  saving: boolean
  /** Mensaje del último intento fallido (de `getErrorMessage`), o null. */
  error: string | null
  onFinish: () => void
  onCancel: () => void
}

const finishClass =
  'cta-up w-full bg-success-700 hover:bg-success-800 disabled:!bg-ink-200 disabled:!text-text-muted disabled:opacity-100 md:h-12 md:text-body'

function FinishButton({ count, saving, onFinish }: Pick<Props, 'count' | 'saving' | 'onFinish'>) {
  return (
    <Button
      variant="confirm"
      size="lg"
      className={finishClass}
      disabled={count === 0}
      loading={saving}
      onClick={onFinish}
      icon={saving ? undefined : <Check className="cta-ic h-5 w-5 md:h-[18px] md:w-[18px]" strokeWidth={2.4} aria-hidden />}
    >
      Finalizar compra
    </Button>
  )
}

function ContinueButton({ count, onContinue }: Pick<Props, 'count' | 'onContinue'>) {
  return (
    <Button size="lg" className="w-full md:h-12 md:text-body" disabled={count === 0} onClick={onContinue}>
      Continuar a precios y pagos
    </Button>
  )
}

function BackButton({ saving, onBack, className }: Pick<Props, 'saving' | 'onBack'> & { className: string }) {
  return (
    <Button variant="secondary" onClick={onBack} disabled={saving} className={className}>
      Volver a productos
    </Button>
  )
}

const failBox = (message: string) => (
  <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-[13px] font-medium text-danger-700">
    {message}
  </p>
)

/** Resumen lateral de desktop. */
export function IngresoAside(p: Props) {
  return (
    <Reveal
      index={3}
      className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-sh-1"
    >
      <h2 className="text-base font-bold text-text">Resumen</h2>
      <dl className="m-0 flex flex-col gap-2.5 text-body-sm">
        <div className="flex justify-between">
          <dt className="text-text-muted">Productos</dt>
          <dd className="m-0 font-semibold tabular-nums">{p.count}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-text-muted">Productos nuevos</dt>
          <dd className="m-0 font-semibold tabular-nums">{p.newCount}</dd>
        </div>
        <div className="flex items-center justify-between border-t border-ink-100 pt-3">
          <dt className="font-semibold">Unidades que entran</dt>
          <dd className={`m-0 text-[22px] font-extrabold tabular-nums ${p.units ? 'text-success-700' : 'text-text-muted'}`}>
            +{p.units}
          </dd>
        </div>
        <div className="flex justify-between border-t border-ink-100 pt-3">
          <dt className="text-text-muted">Mercadería</dt>
          <dd className="m-0 font-semibold tabular-nums">{formatMoney(p.goods)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-text-muted">Costos adicionales</dt>
          <dd className="m-0 font-semibold tabular-nums">{formatMoney(p.extras)}</dd>
        </div>
        <div className="flex items-center justify-between border-t border-ink-100 pt-3">
          <dt className="font-semibold">Total de la compra</dt>
          <dd className="m-0 text-[22px] font-extrabold tabular-nums">{formatMoney(p.goods + p.extras)}</dd>
        </div>
      </dl>
      {p.step === 2 && p.due > 0 && (
        <p className="flex justify-between rounded-control border border-warning-200 bg-warning-50 px-3 py-2.5 text-[13.5px] font-semibold tabular-nums text-warning-700">
          <span>Queda sin pagar</span>
          <span>{formatMoney(p.due)}</span>
        </p>
      )}
      {p.confirmed ? (
        <ConfirmedCard noun="Compra" sign="+" result={p.confirmed} />
      ) : (
        <>
          {p.error && failBox(p.error)}
          {p.step === 1 ? (
            <ContinueButton count={p.count} onContinue={p.onContinue} />
          ) : (
            <>
              <FinishButton count={p.count} saving={p.saving} onFinish={p.onFinish} />
              <BackButton saving={p.saving} onBack={p.onBack} className="w-full" />
            </>
          )}
          {p.count === 0 && <p className="text-center text-[12.5px] text-text-muted">Agregá al menos un producto.</p>}
          <Button variant="ghost" onClick={p.onCancel} disabled={p.saving} className="w-full text-ink-700 hover:bg-ink-100">
            Cancelar compra
          </Button>
        </>
      )}
    </Reveal>
  )
}

/** Pie fijo de mobile. */
export function IngresoFooter(p: Props) {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2.5 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3">
      {p.confirmed ? (
        <ConfirmedCard noun="Compra" sign="+" result={p.confirmed} compact />
      ) : (
        <>
          <div className="flex items-baseline justify-between">
            <span className="text-sm tabular-nums text-ink-600">
              {p.count} {p.count === 1 ? 'producto' : 'productos'}
              {p.newCount > 0 && ` · ${p.newCount} ${p.newCount === 1 ? 'nuevo' : 'nuevos'}`}
            </span>
            <span className={`text-[22px] font-extrabold tabular-nums ${p.units ? 'text-success-700' : 'text-text-muted'}`}>
              +{p.units} u.
            </span>
          </div>
          {p.extras > 0 && (
            <p className="text-[12.5px] tabular-nums text-text-muted">
              Mercadería {formatMoney(p.goods)} + adicionales {formatMoney(p.extras)}
            </p>
          )}
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-ink-600">Total de la compra</span>
            <span className="text-[17px] font-extrabold tabular-nums">{formatMoney(p.goods + p.extras)}</span>
          </div>
          {p.step === 2 && p.due > 0 && (
            <div className="flex justify-between text-[13px] font-semibold tabular-nums text-warning-700">
              <span>Queda sin pagar</span>
              <span>{formatMoney(p.due)}</span>
            </div>
          )}
          {p.error && failBox(p.error)}
          {p.step === 1 ? (
            <ContinueButton count={p.count} onContinue={p.onContinue} />
          ) : (
            <div className="flex gap-2.5">
              <BackButton saving={p.saving} onBack={p.onBack} className="flex-none !px-3" />
              <div className="min-w-0 flex-1 whitespace-nowrap [&_button]:!px-2">
                <FinishButton count={p.count} saving={p.saving} onFinish={p.onFinish} />
              </div>
            </div>
          )}
          {p.count === 0 && <p className="text-center text-[12.5px] text-text-muted">Agregá al menos un producto.</p>}
        </>
      )}
    </footer>
  )
}
