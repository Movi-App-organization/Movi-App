import { ArrowUpFromLine } from 'lucide-react'
import type { StockLine } from '../../../types/stock'
import { StockEmpty } from '../shared/StockEmpty'
import { StockItem } from '../shared/StockItem'
import { isOver, overMessage } from './stockOut'

export function EgresoList({
  lines,
  units,
  lastAdded,
  readOnly,
  onQuantity,
  onRemove,
}: {
  lines: StockLine[]
  units: number
  lastAdded: string | null
  readOnly: boolean
  onQuantity: (id: StockLine['variantId'], n: number) => void
  onRemove: (id: StockLine['variantId']) => void
}) {
  return (
    <section
      aria-label="Productos a descontar"
      className="flex flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-card md:border md:border-border md:bg-surface md:shadow-sh-1"
    >
      <div className="hidden items-center justify-between border-b border-ink-100 px-[18px] py-3.5 md:flex">
        <h2 className="text-base font-bold text-text">Productos a descontar</h2>
        <span className="text-[13px] tabular-nums text-text-muted" aria-live="polite">
          {units} {units === 1 ? 'unidad' : 'unidades'}
        </span>
      </div>
      {lines.length === 0 ? (
        <StockEmpty
          icon={ArrowUpFromLine}
          tone="neutral"
          title="Todavía no agregaste productos"
          description="Buscá el producto que sale del stock y elegí cuántas unidades descontar."
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0 md:gap-0">
          {lines.map((l) => (
            <StockItem
              key={l.variantId}
              line={l}
              animateIn={lastAdded === String(l.variantId)}
              readOnly={readOnly}
              error={isOver(l) ? overMessage(l) : undefined}
              meta={<>Disponible {l.stock}</>}
              onQuantity={(n) => onQuantity(l.variantId, n)}
              onRemove={() => onRemove(l.variantId)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
