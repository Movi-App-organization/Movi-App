import { Check, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import type { Discount, SaleLine } from '../../../types/sales'
import { formatMoney } from '../../../utils/format'
import { StockEmpty } from '../../stock/shared/StockEmpty'
import { DiscountField } from './DiscountField'
import { canToggleBackorder, isOverStock, lineDiscount, lineGross, lineKey, lineName, lineNet } from './saleMath'

const stepBtn =
  'step-btn flex h-[34px] w-[34px] items-center justify-center rounded-control text-ink-700 hover:bg-ink-100 disabled:cursor-not-allowed disabled:text-ink-300 disabled:hover:bg-transparent max-md:h-10 max-md:w-10'

function Row({
  line,
  animateIn,
  canToggle,
  onToggleBackorder,
  onQuantity,
  onDiscount,
  onRemove,
}: {
  line: SaleLine
  animateIn: boolean
  canToggle: boolean
  onToggleBackorder: () => void
  onQuantity: (n: number) => void
  onDiscount: (d: Discount) => void
  onRemove: () => void
}) {
  const name = lineName(line)
  const disc = lineDiscount(line)
  const over = isOverStock(line)
  const backorder = Boolean(line.isBackorder)
  return (
    <li
      className={`flex flex-col gap-2.5 rounded-card border p-3 ${backorder ? 'bg-warning-50/40' : 'bg-surface'} md:rounded-none md:border-0 md:border-b md:border-ink-100 md:px-[18px] md:py-3.5 md:last:border-b-0 ${
        over ? 'border-danger-200 md:bg-danger-50/40' : 'border-border'
      } ${
        animateIn ? 'item-in item-flash' : ''
      }`}
    >
      <div className="grid items-center gap-x-3 gap-y-2 [grid-template-areas:'name_total'_'del_step'] max-md:grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_110px_auto] md:[grid-template-areas:'name_step_total_del']">
        <div className="min-w-0 [grid-area:name]">
          <p className="text-[14.5px] font-semibold text-text">{name}</p>
          <p className="text-[12.5px] tabular-nums text-text-muted">
            <span className="font-mono">{line.code}</span> · {formatMoney(line.price)} c/u
            <span className={backorder ? undefined : 'max-md:hidden'}> · {backorder ? 'sin entregar' : `stock ${line.stock}`}</span>
            {disc > 0 && line.discount.type === 'percent' && (
              <span className="md:hidden"> · −{line.discount.value} %</span>
            )}
          </p>
        </div>
        <div className="text-right [grid-area:total]">
          <p className="text-[15px] font-bold tabular-nums text-text">{formatMoney(lineNet(line))}</p>
          {disc > 0 && <p className="text-[12.5px] tabular-nums text-text-muted line-through">{formatMoney(lineGross(line))}</p>}
        </div>
        <div className="inline-flex items-center justify-self-end rounded-control border border-border bg-surface [grid-area:step]">
          <button type="button" aria-label={`Restar una de ${name}`} disabled={line.quantity <= 1} onClick={() => onQuantity(line.quantity - 1)} className={stepBtn}>
            <Minus className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />
          </button>
          <span className="w-9 text-center text-base font-bold tabular-nums md:w-8 md:text-sm" aria-label={`Cantidad: ${line.quantity}`}>
            {line.quantity}
          </span>
          <button type="button" aria-label={`Sumar una de ${name}`} onClick={() => onQuantity(line.quantity + 1)} className={`${stepBtn} text-primary-600`}>
            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />
          </button>
        </div>
        <button
          type="button"
          aria-label={`Quitar ${name}`}
          onClick={onRemove}
          className="del-btn flex h-10 items-center justify-center justify-self-start rounded-control px-2.5 text-sm font-semibold text-danger-600 [grid-area:del] hover:bg-danger-50 md:w-10 md:px-0"
        >
          <span className="md:hidden">Quitar</span>
          <Trash2 className="h-[18px] w-[18px] max-md:hidden" aria-hidden />
        </button>
      </div>
      {over ? (
        <p role="alert" className="text-[13px] text-danger-700">
          Supera el stock disponible ({line.stock} u.). Bajala{canToggle ? ' o marcala por encargo' : ''} para continuar.
        </p>
      ) : (
        !backorder && line.quantity >= line.stock && (
          <p className="text-[12.5px] text-warning-700">Es todo el stock disponible ({line.stock} u.).</p>
        )
      )}
      <div className="flex flex-wrap items-center gap-2.5 md:border-t md:border-dashed md:border-ink-100 md:pt-2.5">
        <button
          type="button"
          role="checkbox"
          aria-checked={backorder}
          aria-label={`${name} por encargo`}
          disabled={!canToggle}
          onClick={onToggleBackorder}
          className={`inline-flex min-h-10 items-center gap-2 text-[13px] font-semibold disabled:cursor-default max-md:basis-full md:mr-auto md:min-h-7 ${
            backorder ? 'text-warning-700' : canToggle ? 'text-ink-600' : 'text-ink-300'
          }`}
        >
          <span
            className={`flex h-5 w-5 flex-none items-center justify-center rounded-md border-[1.5px] ${
              backorder ? `border-warning-700 bg-warning-700 ${canToggle ? '' : 'opacity-60'}` : 'border-ink-300 bg-surface'
            }`}
            aria-hidden
          >
            {backorder && <Check className="h-3.5 w-3.5 text-warning-50" strokeWidth={3.4} />}
          </span>
          Por encargo
        </button>
        <span className="text-[13px] font-semibold text-ink-700">Descuento</span>
        <DiscountField value={line.discount} onChange={onDiscount} label={`Tipo de descuento de ${name}`} inputLabel={`Valor del descuento de ${name}`} />
        {disc > 0 && <span className="text-[13px] font-semibold tabular-nums text-success-700">−{formatMoney(disc)}</span>}
      </div>
    </li>
  )
}

export function SaleItems({
  lines,
  units,
  lastAdded,
  onQuantity,
  onDiscount,
  onRemove,
  onToggleBackorder,
}: {
  lines: SaleLine[]
  units: number
  lastAdded: string | null
  onQuantity: (line: SaleLine, n: number) => void
  onDiscount: (line: SaleLine, d: Discount) => void
  onRemove: (line: SaleLine) => void
  onToggleBackorder: (line: SaleLine) => void
}) {
  return (
    <section
      aria-label="Pedido"
      className="flex flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-card md:border md:border-border md:bg-surface md:shadow-sh-1"
    >
      <div className="hidden items-center justify-between border-b border-ink-100 px-[18px] py-3.5 md:flex">
        <h2 className="text-base font-bold text-text">Pedido</h2>
        <span className="text-[13px] tabular-nums text-text-muted" aria-live="polite">
          {units} {units === 1 ? 'unidad' : 'unidades'}
        </span>
      </div>
      {lines.length === 0 ? (
        <StockEmpty
          icon={ShoppingBag}
          tone="neutral"
          title="El pedido está vacío"
          description="Escaneá la etiqueta o escribí el código del producto."
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0 md:gap-0">
          {lines.map((l) => (
            <Row
              key={lineKey(l)}
              line={l}
              animateIn={lastAdded === lineKey(l)}
              canToggle={canToggleBackorder(lines, l)}
              onQuantity={(n) => onQuantity(l, n)}
              onDiscount={(d) => onDiscount(l, d)}
              onRemove={() => onRemove(l)}
              onToggleBackorder={() => onToggleBackorder(l)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
