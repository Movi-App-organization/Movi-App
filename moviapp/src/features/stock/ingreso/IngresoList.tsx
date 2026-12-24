import { ArrowDownToLine } from 'lucide-react'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import type { StockInLine } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { StockEmpty } from '../shared/StockEmpty'
import { StockItem } from '../shared/StockItem'
import { costError, lineCost } from './stockIn'

export function IngresoList({
  lines,
  lastAdded,
  readOnly,
  onQuantity,
  onRemove,
  showErrors,
  onCost,
}: {
  lines: StockInLine[]
  lastAdded: string | null
  readOnly: boolean
  onQuantity: (id: StockInLine['variantId'], n: number) => void
  onRemove: (id: StockInLine['variantId']) => void
  showErrors: boolean
  onCost: (id: StockInLine['variantId'], value: string) => void
}) {
  return (
    <section
      aria-label="Lista del ingreso"
      className="flex flex-col gap-2.5 md:gap-0 md:overflow-hidden md:rounded-card md:border md:border-border md:bg-surface md:shadow-sh-1"
    >
      <div className="hidden items-center justify-between border-b border-ink-100 px-[18px] py-3.5 md:flex">
        <h2 className="text-base font-bold text-text">Lista del ingreso</h2>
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
                <div className="flex items-start justify-between gap-3 md:justify-end md:gap-6">
                  <div className="w-[150px]">
                    <label htmlFor={`cost-${l.variantId}`} className="mb-1 block text-[12.5px] font-semibold text-ink-700">
                      Costo por unidad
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
                  <div className="text-right md:w-[130px]">
                    <p className="mb-1 text-[12.5px] text-text-muted">Subtotal</p>
                    <p className="leading-10 text-body-sm font-bold tabular-nums">{formatMoney(lineCost(l))}</p>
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
