import { Plus, X } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import type { ExtraCost } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { extraErrors, extraPerUnit, extrasTotal, MAX_CONCEPT, MAX_EXTRAS, newExtra } from './extras'

const errorText = (id: string, message?: string) =>
  message ? (
    <p id={id} role="alert" className="mt-1 text-[12px] text-danger-700">{message}</p>
  ) : null

/** Paso 1: envío, embalaje u otros gastos de la compra, repartidos entre todas las unidades. */
export function IngresoExtras({
  extras,
  units,
  showErrors,
  onChange,
}: {
  extras: ExtraCost[]
  units: number
  showErrors: boolean
  onChange: (extras: ExtraCost[]) => void
}) {
  const total = extrasTotal(extras)
  const perUnit = extraPerUnit(extras, units)
  const update = (id: string, patch: Partial<ExtraCost>) =>
    onChange(extras.map((e) => (e.id === id ? { ...e, ...patch } : e)))

  return (
    <section aria-label="Costos adicionales" className="overflow-hidden rounded-card border border-border bg-surface shadow-sh-1">
      <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-3 py-3 md:px-[18px] md:py-3.5">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-text">Costos adicionales</h2>
          <p className="mt-0.5 text-[13px] text-text-muted">Se reparten entre todas las unidades de la compra.</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="addc h-9 flex-none whitespace-nowrap text-primary-700"
          icon={<Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden />}
          disabled={extras.length >= MAX_EXTRAS}
          onClick={() => onChange([...extras, newExtra()])}
        >
          Agregar costo
        </Button>
      </div>

      {extras.length === 0 ? (
        <p className="px-[18px] py-6 text-center text-body-sm text-text-muted">
          Sin costos adicionales. Agregá el envío u otro gasto de esta compra.
        </p>
      ) : (
        <>
          <ul className="m-0 list-none p-0">
            {extras.map((e, i) => {
              const errors = showErrors ? extraErrors(e) : {}
              const name = e.concept.trim() || `costo ${i + 1}`
              return (
                <li
                  key={e.id}
                  className="grid grid-cols-[minmax(0,1fr)_40px] items-start gap-2 border-b border-ink-100 px-3 py-3 md:grid-cols-[minmax(0,1fr)_150px_40px] md:gap-3.5 md:px-[18px]"
                >
                  <div className="order-1">
                    <input
                      type="text"
                      autoComplete="off"
                      maxLength={MAX_CONCEPT}
                      placeholder="Ej.: Envío"
                      value={e.concept}
                      onChange={(ev) => update(e.id, { concept: ev.target.value })}
                      aria-label={`Concepto del costo ${i + 1}`}
                      aria-invalid={Boolean(errors.concept)}
                      aria-describedby={errors.concept ? `${e.id}-c` : undefined}
                      className={inputClass(Boolean(errors.concept))}
                    />
                    {errorText(`${e.id}-c`, errors.concept)}
                  </div>
                  <div className="order-3 col-span-2 md:order-2 md:col-span-1">
                    <MoneyInput
                      value={e.amount}
                      onValueChange={(amount) => update(e.id, { amount })}
                      aria-label={`Monto de ${name}`}
                      aria-invalid={Boolean(errors.amount)}
                      aria-describedby={errors.amount ? `${e.id}-m` : undefined}
                      className={inputClass(Boolean(errors.amount), 'tabular-nums')}
                    />
                    {errorText(`${e.id}-m`, errors.amount)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onChange(extras.filter((x) => x.id !== e.id))}
                    aria-label={`Quitar ${name}`}
                    className="del-btn order-2 flex h-12 w-10 items-center justify-center rounded-control text-danger-600 hover:bg-danger-50 md:order-3 md:h-[42px]"
                  >
                    <X className="h-[18px] w-[18px]" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 bg-ink-50 px-3 py-3 text-[13px] tabular-nums md:px-[18px] md:py-3.5">
            {units === 0 ? (
              <span className="text-text-muted">Agregá productos para repartirlos.</span>
            ) : (
              <>
                <span className="text-ink-600">
                  {formatMoney(total)} ÷ {units} {units === 1 ? 'unidad' : 'unidades'}
                  {perUnit * units !== total && ', ajustado a $ 50'}
                </span>
                <strong className="whitespace-nowrap text-body-sm">+ {formatMoney(perUnit)} por unidad</strong>
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}
