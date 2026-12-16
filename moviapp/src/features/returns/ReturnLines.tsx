import { Check, PackageX } from 'lucide-react'
import { formatMoney } from '../../utils/format'
import type { SaleDetail } from '../../types/returns'
import { lineName } from '../sales/new/saleMath'
import { maxReturnable, unitCredit } from './returnMath'
import { QtyStepper } from './QtyStepper'

export function ReturnLines({
  sale,
  qty,
  damaged,
  units,
  onQty,
  onDamaged,
}: {
  sale: SaleDetail | undefined
  qty: Record<string, number>
  damaged: Record<string, boolean>
  units: number
  onQty: (key: string, n: number) => void
  onDamaged: (key: string, v: boolean) => void
}) {
  return (
    <section aria-label="Qué devuelve" className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-3.5 shadow-sh-1 md:rounded-card md:p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-text">¿Qué devuelve?</h2>
        <span className="text-[13px] tabular-nums text-text-muted" aria-live="polite">
          {units} {units === 1 ? 'unidad' : 'unidades'}
        </span>
      </div>
      {!sale && <p className="text-body-sm text-text-muted">Los productos aparecen cuando cargás una venta pagada y entregada.</p>}
      {sale?.lines.map((l) => {
        const key = String(l.variantId)
        const max = maxReturnable(l)
        const q = qty[key] ?? 0
        const dmg = damaged[key] ?? false
        const name = lineName(l)
        const credit = unitCredit(l, sale) * q
        return (
          <div key={key} className="flex flex-col gap-2.5 rounded-xl border border-ink-100 p-3 md:p-3.5">
            <div className="grid items-center gap-x-4 gap-y-2.5 max-md:grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_110px]">
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold text-text">{name}</p>
                <p className="text-[12.5px] tabular-nums text-text-muted">
                  <span className="font-mono">{l.code}</span> · vendido {l.quantity} ·{' '}
                  {max > 0 ? `se puede devolver ${max}` : <span className="font-semibold text-ink-700">ya devuelto</span>}
                </p>
              </div>
              <p className="text-right text-[15px] font-bold tabular-nums text-text md:order-3">
                {formatMoney(credit)}
                <span className="block text-[11.5px] font-normal text-text-muted">crédito</span>
              </p>
              <div className="max-md:col-span-2 max-md:flex max-md:items-center max-md:justify-between md:order-2">
                <span className="text-[13px] font-semibold text-ink-700 md:hidden">Unidades a devolver</span>
                <QtyStepper value={q} min={0} max={max} name={name} disabled={max === 0} onChange={(n) => onQty(key, n)} />
              </div>
            </div>
            {q > 0 && (
              <div className="item-in flex flex-wrap items-center gap-2.5 border-t border-dashed border-ink-100 pt-2.5">
                <span className="text-[13px] font-semibold text-ink-700">¿En qué estado vuelve?</span>
                <div role="radiogroup" aria-label={`Estado de ${name}`} className="inline-flex gap-0.5 rounded-[9px] bg-ink-100 p-[3px]">
                  {([false, true] as const).map((isDmg) => {
                    const on = dmg === isDmg
                    return (
                      <button
                        key={String(isDmg)}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => onDamaged(key, isDmg)}
                        className={`h-8 rounded-[7px] px-3 text-[12.5px] font-semibold transition-[background-color,color] duration-fast ${
                          on ? `bg-surface shadow-sh-1 ${isDmg ? 'text-danger-700' : 'text-text'}` : 'text-text-muted hover:text-ink-700'
                        }`}
                      >
                        {isDmg ? 'Dañado' : 'Buen estado'}
                      </button>
                    )
                  })}
                </div>
                <span className={`flex items-center gap-1.5 text-[13px] font-medium ${dmg ? 'text-danger-700' : 'text-success-700'}`}>
                  {dmg ? <PackageX className="h-4 w-4" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                  {dmg ? 'No se repone: queda registrado como dañado.' : `Se repone al stock: +${q}`}
                </span>
              </div>
            )}
          </div>
        )
      })}
      {sale && (
        <p className="text-[12.5px] leading-snug text-text-muted">
          El crédito descuenta en proporción el descuento general de la venta. Lo marcado como dañado no vuelve al stock.
        </p>
      )}
    </section>
  )
}
