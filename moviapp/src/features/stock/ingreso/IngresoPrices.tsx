import { ArrowRight } from 'lucide-react'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import { getErrorMessage } from '../../../lib/errorMessage'
import type { StockInLine } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { parsePrice } from '../../../utils/product-form'
import { gainPct } from '../../../utils/suggested-price'
import { lineName } from '../shared/stockLines'
import { costChanged, finalCost, lineSuggestion, priceError } from './stockIn'

const gainText = (g: number) => (g < 0 ? `Perdés ${-g}%` : `Ganás ${g}%`)
const segment = (on: boolean) =>
  `h-11 rounded-sm px-3 text-[12.5px] font-semibold tabular-nums md:h-8 ${on ? 'bg-surface text-primary-700 shadow-sh-1' : 'text-ink-700'}`

/** Paso 2: costo final, ganancia y precio de venta, con el sugerido. */
export function IngresoPrices({
  lines, perUnit, markup, markupError, onRetryMarkup, readOnly, showErrors, onPrice, onSuggested, onAllSuggested,
}: {
  lines: StockInLine[]
  perUnit: number
  /** `null` mientras no se conoce. */
  markup: number | null
  markupError: unknown
  onRetryMarkup: () => void
  readOnly: boolean
  showErrors: boolean
  onPrice: (id: StockInLine['variantId'], value: string) => void
  onSuggested: (id: StockInLine['variantId']) => void
  onAllSuggested: () => void
}) {
  const anySuggestion = lines.some((l) => lineSuggestion(l, perUnit, markup ?? 0) !== null)
  return (
    <section
      aria-label="Precios de venta"
      className="flex flex-col gap-2.5 md:gap-0 md:overflow-hidden md:rounded-card md:border md:border-border md:bg-surface md:shadow-sh-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 md:border-b md:border-ink-100 md:px-[18px] md:py-3.5">
        <div className="min-w-0 flex-[1_1_300px]">
          <h2 className="text-base font-bold text-text">Precios de venta</h2>
          <p className="mt-0.5 text-[13px] text-text-muted">
            La ganancia es sobre el costo final. El costo y el precio se aplican a todo el stock del producto.
          </p>
        </div>
        {anySuggestion && !readOnly && (
          <button type="button" onClick={onAllSuggested} className="h-9 rounded-control border border-border bg-surface px-3 text-[13px] font-semibold text-primary-700">
            Usar todos los sugeridos
          </button>
        )}
      </div>
      {Boolean(markupError) && (
        <p role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-[13px] font-medium text-warning-700 md:m-3">
          No pudimos traer la ganancia sugerida: {getErrorMessage(markupError)}
          <button type="button" onClick={onRetryMarkup} className="font-semibold underline">Reintentar</button>
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0 md:gap-0">
        {lines.map((l) => {
          const purchase = parsePrice(l.newCost)
          const cost = purchase === null ? null : finalCost(l, perUnit)
          const price = parsePrice(l.newPrice)
          const error = showErrors ? priceError(l) : undefined
          const changed = costChanged(l, perUnit)
          const suggested = lineSuggestion(l, perUnit, markup ?? 0)
          const before = l.price !== undefined && l.cost !== undefined ? gainPct(l.price, l.cost) : null
          const current = l.price !== undefined && cost !== null ? gainPct(l.price, cost) : null
          const next = price !== null && cost !== null ? gainPct(price, cost) : null
          const goal = markup || before
          return (
            <li
              key={l.variantId}
              className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-3 md:grid md:grid-cols-[minmax(0,1fr)_104px_18px_232px] md:items-start md:gap-4 md:rounded-none md:border-0 md:border-b md:border-ink-100 md:px-[18px] md:py-4 md:last:border-b-0"
            >
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold text-text md:text-sm">{lineName(l)}</p>
                <p className="break-all font-mono text-[12px] text-text-muted">{l.code}</p>
                <p className="mt-1.5 text-[13.5px] tabular-nums text-text">
                  Costo final <strong>{cost === null ? '—' : formatMoney(cost)}</strong>
                </p>
                {purchase !== null && perUnit > 0 && (
                  <p className="text-[12px] tabular-nums text-text-muted">
                    {formatMoney(purchase)} de compra + {formatMoney(perUnit)} de adicionales
                  </p>
                )}
              </div>
              <div>
                <p className="text-[12.5px] text-text-muted">Precio actual</p>
                <p className="mt-1 text-base font-bold tabular-nums text-text">{l.price === undefined ? '—' : formatMoney(l.price)}</p>
                {current !== null && (
                  <p className={`mt-1 text-[12.5px] font-semibold ${before !== null && current < before ? 'text-warning-700' : 'text-success-700'}`}>
                    {gainText(current)}
                  </p>
                )}
                {changed && before !== null && <p className="text-[12px] text-text-muted">antes {before}%</p>}
              </div>
              <ArrowRight className="mt-6 hidden h-[18px] w-[18px] text-text-muted md:block" aria-hidden />
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <label htmlFor={`price-${l.variantId}`} className="text-[12.5px] font-semibold text-ink-700">Precio nuevo</label>
                  {next !== null && (
                    <span className={`text-[12.5px] font-semibold ${goal !== null && next < goal - 1 ? 'text-warning-700' : 'text-success-700'}`}>
                      {gainText(next)}
                    </span>
                  )}
                </div>
                <MoneyInput
                  id={`price-${l.variantId}`}
                  value={l.newPrice}
                  onValueChange={(v) => onPrice(l.variantId, v)}
                  readOnly={readOnly}
                  aria-invalid={Boolean(error)}
                  className={inputClass(Boolean(error), '!h-11 !text-[17px] font-bold tabular-nums')}
                />
                {error && <p role="alert" className="text-[12px] text-danger-700">{error}</p>}
                {suggested !== null && !readOnly && (
                  <div className="flex gap-0.5 rounded-control bg-ink-100 p-[3px]">
                    <button type="button" aria-pressed={price === suggested} onClick={() => onSuggested(l.variantId)} className={`flex-1 ${segment(price === suggested)}`}>
                      Sugerido {formatMoney(suggested)}
                    </button>
                    {l.price !== undefined && (
                      <button type="button" aria-pressed={price === l.price && price !== suggested} onClick={() => onPrice(l.variantId, formatMoney(l.price!))} className={segment(price === l.price && price !== suggested)}>
                        Mantener
                      </button>
                    )}
                  </div>
                )}
                {changed && markup === 0 && <p className="text-[12px] text-text-muted">Sin precio sugerido</p>}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
