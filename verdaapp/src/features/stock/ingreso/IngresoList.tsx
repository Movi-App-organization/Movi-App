import { ArrowDownToLine } from 'lucide-react'
import type { StockLine } from '../../../types/stock'
import { StockEmpty } from '../shared/StockEmpty'
import { StockItem } from '../shared/StockItem'

export function IngresoList({
  lines,
  lastAdded,
  readOnly,
  onQuantity,
  onRemove,
}: {
  lines: StockLine[]
  lastAdded: string | null
  readOnly: boolean
  onQuantity: (id: StockLine['variantId'], n: number) => void
  onRemove: (id: StockLine['variantId']) => void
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
            />
          ))}
        </ul>
      )}
    </section>
  )
}
