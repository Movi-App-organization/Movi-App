import { useAnimatedNumber } from '../../../hooks/useAnimatedNumber'
import type { Discount } from '../../../types/sales'
import { formatMoney } from '../../../utils/format'
import { Button } from '../../../components/ui/Button'
import { DiscountField } from './DiscountField'
import { applyRounding, roundTarget } from './saleMath'
import type { Totals } from './saleMath'

/** Monto que "rueda" al cambiar; los lectores de pantalla oyen solo el valor final. */
export function AnimatedMoney({ value, className = '' }: { value: number; className?: string }) {
  const shown = useAnimatedNumber(value)
  return (
    <span className={`tabular-nums ${className}`}>
      <span aria-hidden>{formatMoney(shown)}</span>
      <span className="sr-only" role="status">
        {formatMoney(value)}
      </span>
    </span>
  )
}

/** Descuento general (% o $) y, si el total no termina en 00, "Redondear a $ X". */
export function GeneralDiscount({
  totals,
  general,
  onGeneral,
}: {
  totals: Totals
  general: Discount
  onGeneral: (d: Discount) => void
}) {
  const target = roundTarget(totals.total)
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-base font-bold text-text">Descuento general</h2>
      <div className="flex flex-wrap items-center gap-2.5">
        <DiscountField value={general} onChange={onGeneral} label="Tipo de descuento general" inputLabel="Valor del descuento general" />
        <span className="text-[12.5px] text-text-muted">sobre el subtotal con descuentos</span>
      </div>
      {target !== null && (
        <div>
          <Button variant="secondary" size="sm" onClick={() => onGeneral(applyRounding(totals, target))} className="text-primary-700">
            Redondear a {formatMoney(target)}
          </Button>
        </div>
      )}
    </div>
  )
}

export function TotalsBreakdown({ totals }: { totals: Totals }) {
  return (
    <dl className="m-0 flex flex-col gap-2 text-body-sm">
      <div className="flex justify-between">
        <dt className="text-text-muted">Subtotal</dt>
        <dd className="m-0 tabular-nums">{formatMoney(totals.subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-text-muted">Descuentos por ítem</dt>
        <dd className="m-0 tabular-nums">−{formatMoney(totals.itemDiscount)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-text-muted">Descuento general</dt>
        <dd className="m-0 tabular-nums">−{formatMoney(totals.generalDiscount)}</dd>
      </div>
      <div className="flex items-baseline justify-between border-t border-ink-100 pt-3">
        <dt className="font-semibold">Total</dt>
        <dd className="m-0 text-[28px] font-extrabold leading-none text-text">
          <AnimatedMoney value={totals.total} />
        </dd>
      </div>
    </dl>
  )
}
