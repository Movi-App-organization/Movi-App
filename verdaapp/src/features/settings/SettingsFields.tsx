import { inputClass } from '../../components/ui/fieldStyles'
import { formatMoney } from '../../utils/format'
import { suggestedPrice } from '../../utils/suggested-price'
import { cleanDigits, toggleThreshold, typeThreshold } from './settingsForm'
import type { SettingsForm } from './settingsForm'

const EXAMPLE_COST = 11500
const card = 'flex flex-col gap-4 rounded-card border border-border bg-surface p-4 shadow-sh-1 md:p-6'
const help = 'mt-1 text-[13.5px] leading-normal text-text-muted'
const note = 'rounded-control bg-ink-50 px-3.5 py-3 text-[13.5px] leading-normal tabular-nums text-ink-700'
const numberInput = '!h-12 !text-lg font-bold tabular-nums'

function thresholdText(on: boolean, units: number) {
  if (!on) return 'Desactivado: no se marca ningún producto con stock bajo. Los que están en 0 siguen figurando como sin stock.'
  if (!units) return 'Escribí desde cuántas unidades se considera stock bajo (mínimo 1).'
  const amount = units === 1 ? '1 unidad' : `${units} unidades`
  return `Se marca como stock bajo un talle o color con ${amount} o menos. Los que están en 0 figuran como sin stock.`
}

export function SettingsFields({ form, readOnly, onChange }: {
  form: SettingsForm
  readOnly: boolean
  onChange: (next: SettingsForm) => void
}) {
  const suggested = suggestedPrice(EXAMPLE_COST, Number(form.markup))
  return (
    <>
      <section className={card}>
        <h2 className="text-base font-bold text-text">Precios</h2>
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-8">
          <div className="max-w-[520px]">
            <label htmlFor="suggested-markup" className="text-[15px] font-semibold text-text">Ganancia sugerida</label>
            <p className={help}>
              Porcentaje sobre el costo final. Se usa para sugerir el precio de venta en cada ingreso. El precio siempre se
              puede cambiar.
            </p>
          </div>
          <div className="relative md:w-40 md:shrink-0">
            <input
              id="suggested-markup"
              inputMode="numeric"
              autoComplete="off"
              value={form.markup}
              readOnly={readOnly}
              onChange={(e) => onChange({ ...form, markup: cleanDigits(e.target.value) })}
              className={inputClass(false, `${numberInput} !pr-11`)}
            />
            <span className="pointer-events-none absolute right-3.5 top-3 text-[15px] text-text-muted" aria-hidden>%</span>
          </div>
        </div>
        <p role="status" className={note}>
          {suggested === null
            ? 'En 0 no se sugiere ningún precio.'
            : `Ejemplo: si el costo final es ${formatMoney(EXAMPLE_COST)}, el precio sugerido es ${formatMoney(suggested)}.`}
        </p>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-text">Stock</h2>
        {/* Mobile: título y switch arriba, texto y campo abajo. Desktop: texto a la izquierda. */}
        <div className="grid grid-cols-[1fr_auto] items-center gap-3 md:grid-cols-[1fr_auto_auto] md:gap-x-4 md:gap-y-0">
          <p id="low-stock-label" className="text-[15px] font-semibold text-text md:col-start-1 md:row-start-1">
            Umbral de stock bajo
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={form.thresholdOn}
            aria-labelledby="low-stock-label"
            disabled={readOnly}
            onClick={() => onChange(toggleThreshold(form))}
            className="flex h-11 items-center gap-2.5 text-[13.5px] font-semibold text-ink-700 md:col-start-2 md:row-span-2"
          >
            <span className={`relative h-[26px] w-11 rounded-pill transition-colors duration-fast ${form.thresholdOn ? 'bg-success-700' : 'bg-text-muted'}`}>
              <span className={`absolute left-[3px] top-[3px] h-5 w-5 rounded-pill shadow-sh-1 transition-transform duration-base ${form.thresholdOn ? 'translate-x-[18px] bg-on-confirm' : 'bg-white'}`} />
            </span>
            <span className="min-w-[84px] text-left">{form.thresholdOn ? 'Activado' : 'Desactivado'}</span>
          </button>
          <p className={`${help} col-span-2 !mt-0 max-w-[520px] md:col-span-1 md:col-start-1 md:row-start-2`}>
            Si un talle o color baja a esta cantidad o menos, aparece en la lista de stock bajo de Inicio. Cada uno se
            controla por separado.
          </p>
          {form.thresholdOn && (
            <div className="relative col-span-2 md:col-span-1 md:col-start-3 md:row-span-2 md:row-start-1 md:w-40">
              <input
                aria-label="Unidades del umbral"
                inputMode="numeric"
                autoComplete="off"
                value={form.threshold}
                readOnly={readOnly}
                onChange={(e) => onChange(typeThreshold(form, e.target.value))}
                className={inputClass(false, `${numberInput} !pr-[86px]`)}
              />
              <span className="pointer-events-none absolute right-3.5 top-3 text-[15px] text-text-muted" aria-hidden>unidades</span>
            </div>
          )}
        </div>
        <p role="status" className={note}>{thresholdText(form.thresholdOn, Number(form.threshold))}</p>
      </section>
    </>
  )
}
