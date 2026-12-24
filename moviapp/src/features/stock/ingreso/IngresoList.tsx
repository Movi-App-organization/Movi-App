import { ArrowDownToLine } from 'lucide-react'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import type { StockInLine } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { StockEmpty } from '../shared/StockEmpty'
import { StockItem } from '../shared/StockItem'
import { costError, finalCost } from './stockIn'

export function IngresoList({
  lines,
  lastAdded,
  readOnly,
  onQuantity,
  onRemove,
  showErrors,
  onCost,
  perUnit,
}: {
  lines: StockInLine[]
  lastAdded: string | null
  readOnly: boolean
  onQuantity: (id: StockInLine['variantId'], n: number) => void
  onRemove: (id: StockInLine['variantId']) => void
  showErrors: boolean
  onCost: (id: StockInLine['variantId'], value: string) => void
  /** Adicional por unidad, ya ajustado. */
  perUnit: number
}) {
  return (
    <section
      aria-label="Lista de la compra"
      className="flex flex-col gap-2.5 md:gap-0 md:overflow-hidden md:rounded-card md:border md:border-border md:bg-surface md:shadow-sh-1"
    >
      <div className="hidden items-center justify-between border-b border-ink-100 px-[18px] py-3.5 md:flex">
        <h2 className="text-base font-bold text-text">Lista de la compra</h2>
        <span className="text-[13px] tabular-nums text-text-muted" aria-live="polite">
          {lines.length} {lines.length === 1 ? 'ítem' : 'ítems'}
        </span>
      </div>
      {lines.length === 0 ? (
        <StockEmpty
          icon={ArrowDownToLine}
          tone="success"
          title="Todavía no agregaste productos"
          description="Buscá por código o referencia, o escaneá la etiqueta. Cada producto se suma a esta lista."
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0 md:gap-0">
          {lines.map((l) => (
            <StockItem
              key={l.variantId}
              line={l}
              animateIn={lastAdded === String(l.variantId)}
              flash
              readOnly={readOnly}
              meta={
                <>
                  Stock: {l.stock} → <strong className="text-success-700">{l.stock + l.quantity}</strong>
                </>
              }
              onQuantity={(n) => onQuantity(l.variantId, n)}
              onRemove={() => onRemove(l.variantId)}
              extra={
                <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3 md:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-3.5">
                  <div>
                    <label htmlFor={`cost-${l.variantId}`} className="mb-1 block text-[12.5px] font-semibold text-ink-700">
                      Costo de compra
                    </label>
                    <MoneyInput
                      id={`cost-${l.variantId}`}
                      value={l.newCost}
                      onValueChange={(v) => onCost(l.variantId, v)}
                      readOnly={readOnly}
                      aria-invalid={showErrors && Boolean(costError(l))}
                      className={inputClass(showErrors && Boolean(costError(l)), '!h-10 !text-sm tabular-nums')}
                    />
                    {showErrors && costError(l) && (
                      <p role="alert" className="mt-1 text-[12px] text-danger-700">{costError(l)}</p>
                    )}
                  </div>
                  <div>
                    <p className="mb-1 text-[12.5px] text-text-muted">Adicionales</p>
                    <p className="text-body-sm leading-10 tabular-nums text-text-muted">
                      {perUnit > 0 && '+ '}
                      {formatMoney(perUnit)}
                    </p>
                  </div>
                  <div className="text-right md:text-left">
                    <p className="mb-1 text-[12.5px] text-text-muted">Costo final</p>
                    <p className="text-body-sm font-bold leading-10 tabular-nums">{formatMoney(finalCost(l, perUnit))}</p>
                  </div>
                  <div className="col-span-3 flex items-center justify-between border-t border-ink-100 pt-2 md:col-span-1 md:block md:border-0 md:pt-0 md:text-right">
                    <p className="text-[12.5px] text-text-muted md:mb-1">Total</p>
                    <p className="text-body-sm font-bold tabular-nums md:leading-10">{formatMoney(finalCost(l, perUnit) * l.quantity)}</p>
                  </div>
                </div>
              }
            />
          ))}
        </ul>
      )}
    </section>
  )
}
