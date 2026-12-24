import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import type { StockInLine } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import { parsePrice } from '../../../utils/product-form'
import { lineName } from '../shared/stockLines'
import { finalCost, priceError } from './stockIn'

/** Paso 2: costo anterior y nuevo, y el precio de venta para cambiarlo a mano. */
export function IngresoPrices({
  lines,
  readOnly,
  showErrors,
  onPrice,
  perUnit,
}: {
  lines: StockInLine[]
  readOnly: boolean
  showErrors: boolean
  onPrice: (id: StockInLine['variantId'], value: string) => void
  perUnit: number
}) {
  return (
    <section
      aria-label="Precios de venta"
      className="flex flex-col gap-2.5 md:gap-0 md:overflow-hidden md:rounded-card md:border md:border-border md:bg-surface md:shadow-sh-1"
    >
      <div className="md:border-b md:border-ink-100 md:px-[18px] md:py-3.5">
        <h2 className="text-base font-bold text-text">Precios de venta</h2>
        <p className="mt-0.5 text-[13px] text-text-muted">El costo final y el precio se aplican a todo el stock del producto.</p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0 md:gap-0">
        {lines.map((l) => {
          const purchase = parsePrice(l.newCost)
          const cost = purchase === null ? null : finalCost(l, perUnit)
          const price = parsePrice(l.newPrice)
          const error = showErrors ? priceError(l) : undefined
          const costChanged = l.cost !== undefined && cost !== null && cost !== l.cost
          const priceChanged = l.price !== undefined && price !== null && price !== l.price
          return (
            <li
              key={l.variantId}
              className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-3 md:flex-row md:items-start md:gap-6 md:rounded-none md:border-0 md:border-b md:border-ink-100 md:px-[18px] md:py-3.5 md:last:border-b-0"
            >
              <div className="min-w-0 md:flex-1">
                <p className="text-[14.5px] font-semibold text-text md:text-sm">{lineName(l)}</p>
                <p className="break-all font-mono text-[12px] text-text-muted">{l.code}</p>
              </div>
              <div className="flex items-start justify-between gap-4 md:gap-6">
                <div className="md:w-[190px]">
                  <p className="mb-1 text-[12.5px] text-text-muted">Costo final</p>
                  <p className="text-body-sm tabular-nums md:leading-10">
                    {costChanged && l.cost !== undefined && <span className="text-text-muted">{formatMoney(l.cost)} → </span>}
                    <strong>{cost === null ? '—' : formatMoney(cost)}</strong>
                  </p>
                  {purchase !== null && perUnit > 0 && (
                    <p className="text-[12px] tabular-nums text-text-muted">
                      {formatMoney(purchase)} de compra + {formatMoney(perUnit)} de adicionales
                    </p>
                  )}
                </div>
                <div className="w-[150px]">
                  <label htmlFor={`price-${l.variantId}`} className="mb-1 block text-[12.5px] font-semibold text-ink-700">
                    Precio de venta
                  </label>
                  <MoneyInput
                    id={`price-${l.variantId}`}
                    value={l.newPrice}
                    onValueChange={(v) => onPrice(l.variantId, v)}
                    readOnly={readOnly}
                    aria-invalid={Boolean(error)}
                    className={inputClass(Boolean(error), '!h-10 !text-sm tabular-nums')}
                  />
                  {error ? (
                    <p role="alert" className="mt-1 text-[12px] text-danger-700">{error}</p>
                  ) : (
                    priceChanged && l.price !== undefined && (
                      <p className="mt-1 text-[12px] tabular-nums text-text-muted">Antes: {formatMoney(l.price)}</p>
                    )
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
