import { ArrowLeftRight, Banknote, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { formatMoney } from '../../utils/format'
import type { SaleDetail } from '../../types/returns'
import type { SaleVariant } from '../../types/sales'
import { SaleSearch } from '../sales/new/SaleSearch'
import { lineName } from '../sales/new/saleMath'
import { saleHasDiscount } from './returnMath'
import type { PricedPart } from './returnMath'
import type { ReplacementLine } from './returnMath'
import { QtyStepper } from './QtyStepper'

export function ResolutionCard({
  sale,
  resolution,
  replacement,
  keepDiscount,
  discountPreview,
  returnedCredit,
  returnedList,
  replacementParts,
  onResolution,
  onAdd,
  onQty,
  onRemove,
  onKeep,
}: {
  sale: SaleDetail | undefined
  resolution: 'exchange' | 'refund'
  replacement: ReplacementLine[]
  keepDiscount: boolean
  /** Descuento heredado de lo devuelto, aplicado al reemplazo (previsualización). */
  discountPreview: number
  /** Crédito y precio de lista (antes de descuentos) de lo que se eligió devolver. */
  returnedCredit: number
  returnedList: number
  /** Tramos de precio de cada línea de reemplazo (por variantId). */
  replacementParts: Record<string, PricedPart[]>
  onResolution: (r: 'exchange' | 'refund') => void
  onAdd: (v: SaleVariant) => void
  onQty: (key: string, n: number) => void
  onRemove: (key: string) => void
  onKeep: (v: boolean) => void
}) {
  const searchRef = useRef<HTMLInputElement>(null)
  const [noStock, setNoStock] = useState<string | null>(null)
  const exchange = resolution === 'exchange'
  const canKeep = Boolean(sale && saleHasDiscount(sale))
  const inherited =
    returnedList === 0
      ? 'Se aplica en la misma proporción el descuento de lo que elijas devolver.'
      : returnedCredit >= returnedList
        ? 'Lo que devolvés no tuvo descuento: no cambia nada.'
        : `Lo devuelto se pagó ${formatMoney(returnedCredit)} de ${formatMoney(returnedList)} de lista. Aplicado en la misma proporción, un cambio por el mismo precio de lista queda en ${formatMoney(returnedCredit)}.`

  const opt = (value: 'exchange' | 'refund', label: string, Icon: typeof Banknote) => {
    const on = resolution === value
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => onResolution(value)}
        className={`opt flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-center text-sm font-semibold ${
          on ? 'border-2 border-primary-600 bg-primary-50 text-primary-700' : 'border-border bg-surface text-ink-700 hover:border-primary-200'
        }`}
      >
        <Icon className="h-[18px] w-[18px]" aria-hidden />
        {label}
      </button>
    )
  }

  return (
    <section aria-label="Qué se lleva el cliente" className="flex flex-col gap-3.5 rounded-card border border-border bg-surface p-3.5 shadow-sh-1 md:rounded-card md:p-5">
      <h2 className="text-base font-bold text-text">¿Qué se lleva el cliente?</h2>
      <div role="radiogroup" aria-label="Resolución" className="grid gap-2 md:grid-cols-2">
        {opt('exchange', 'Cambio por otro producto', ArrowLeftRight)}
        {opt('refund', 'Devolución del dinero', Banknote)}
      </div>

      {exchange ? (
        <div className="item-in flex flex-col gap-3">
          <SaleSearch
            compact
            inputRef={searchRef}
            label="Producto de reemplazo"
            placeholder="Buscar producto de reemplazo por código o nombre"
            onPick={(v) => {
              if (v.stock <= 0) return setNoStock(lineName(v))
              setNoStock(null)
              onAdd(v)
            }}
          />
          {noStock && (
            <p role="alert" className="text-[13px] text-warning-700">
              {noStock} no tiene stock: elegí otro producto.
            </p>
          )}
          {replacement.map((r) => {
            const key = String(r.variantId)
            const name = lineName(r)
            const over = r.quantity > r.stock
            const parts = replacementParts[key] ?? [{ quantity: r.quantity, unitPrice: r.price, original: false }]
            const lineTotal = parts.reduce((sum, p) => sum + p.unitPrice * p.quantity, 0)
            const fromSale = parts.some((p) => p.original)
            return (
              <div key={key} className="item-in flex flex-col gap-1.5 rounded-xl border border-ink-100 p-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-semibold text-text">{name}</p>
                    <p className="text-[12.5px] tabular-nums text-text-muted">
                      <span className="font-mono">{r.code}</span> ·{' '}
                      {parts.length === 1 ? `${formatMoney(parts[0].unitPrice)} c/u` : parts.map((p) => `${p.quantity} × ${formatMoney(p.unitPrice)}`).join(' + ')}
                      {' '}· stock {r.stock}
                    </p>
                    {fromSale && <p className="text-[12.5px] text-text-muted">Precio de la venta original{parts.some((p) => !p.original) ? ' hasta lo devuelto; el resto, a precio de hoy' : ''}.</p>}
                  </div>
                  <QtyStepper value={r.quantity} min={1} max={r.stock} name={name} onChange={(n) => onQty(key, n)} />
                  <p className="hidden w-24 text-right text-body-sm font-bold tabular-nums md:block">{formatMoney(lineTotal)}</p>
                  <button
                    type="button"
                    aria-label={`Quitar ${name}`}
                    onClick={() => onRemove(key)}
                    className="del-btn flex h-10 w-10 flex-none items-center justify-center rounded-control text-danger-600 hover:bg-danger-50"
                  >
                    <Trash2 className="h-[18px] w-[18px]" aria-hidden />
                  </button>
                </div>
                {over && (
                  <p role="alert" className="text-[13px] text-danger-700">
                    Supera el stock disponible ({r.stock} u.). Bajala para continuar.
                  </p>
                )}
              </div>
            )
          })}
          {replacement.length === 0 && (
            <p className="text-[13px] text-text-muted">Agregá el producto que se lleva a cambio. Sale del stock al confirmar.</p>
          )}
          {canKeep && sale && (
            <button
              type="button"
              role="switch"
              aria-checked={keepDiscount}
              onClick={() => onKeep(!keepDiscount)}
              className="item-in flex items-start gap-3 rounded-xl border border-border bg-ink-50 p-3 text-left transition-colors duration-fast hover:border-primary-200"
            >
              <span aria-hidden className={`mt-0.5 flex h-5 w-9 flex-none items-center rounded-pill p-0.5 transition-colors duration-fast ${keepDiscount ? 'bg-success-700' : 'bg-ink-300'}`}>
                <span className={`h-4 w-4 rounded-full shadow-sh-1 transition-transform duration-fast ${keepDiscount ? 'translate-x-4 bg-on-confirm' : 'bg-white'}`} />
              </span>
              <span className="min-w-0">
                <span className="block text-body-sm font-semibold text-text">Aplicar al reemplazo el descuento de lo devuelto</span>
                <span className="block text-[12.5px] leading-snug text-text-muted">
                  {inherited}
                  {keepDiscount && discountPreview > 0 && ` Acá: −${formatMoney(discountPreview)}.`}
                </span>
              </span>
            </button>
          )}
        </div>
      ) : (
        <p className="item-in rounded-xl bg-ink-50 px-3.5 py-3 text-body-sm text-ink-700">Se le devuelve el crédito completo. Elegí cómo en el resumen.</p>
      )}
    </section>
  )
}
