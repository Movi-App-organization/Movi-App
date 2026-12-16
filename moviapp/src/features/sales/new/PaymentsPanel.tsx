import { Plus, X } from 'lucide-react'
import { formatMoney } from '../../../utils/format'
import type { PaymentMethod, PaymentRow } from '../../../types/sales'
import { IntInput } from './IntInput'
import { METHODS } from './saleMath'
import type { Payment } from './saleMath'

const linkBtn =
  'inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-body-sm font-semibold text-primary-700 transition-colors duration-fast hover:bg-primary-50 md:h-8'

/** Cobro con varios pagos: método + monto por fila, "Cobrar el resto", Cobrado y Saldo pendiente. */
export function PaymentsPanel({
  idPrefix,
  rows,
  payment,
  total,
  hasItems,
  showTotal,
  title = 'Cobro',
  overLabel = 'total',
  emptyText = 'Sin cobros cargados. Si el cliente paga después, la venta queda pendiente.',
  hideStatus = false,
  onChange,
}: {
  idPrefix: string
  rows: PaymentRow[]
  payment: Payment
  total: number
  hasItems: boolean
  showTotal: boolean
  title?: string
  /** "total" (venta) o "diferencia" (cambio): el texto del aviso de cobros de más. */
  overLabel?: string
  emptyText?: string
  hideStatus?: boolean
  onChange: (rows: PaymentRow[]) => void
}) {
  const newId = () => crypto.randomUUID()
  const update = (id: string, patch: Partial<PaymentRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const add = () => onChange([...rows, { id: newId(), method: 'cash', amount: payment.rest }])
  const fillRest = () => {
    if (rows.length === 0) return onChange([{ id: newId(), method: 'cash', amount: payment.rest }])
    const last = rows[rows.length - 1]
    update(last.id, { amount: last.amount + payment.rest })
  }
  const stLabel = !hasItems ? '' : payment.status === 'paid' ? 'Pagada' : payment.status === 'partial' ? 'Pago parcial' : 'Sin cobrar'

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-text">{title}</h2>
        <span hidden={hideStatus} className={`text-[13px] font-semibold ${payment.status === 'paid' ? 'text-success-700' : 'text-warning-700'}`}>{stLabel}</span>
      </div>
      {rows.map((r, i) => (
        <div key={r.id} className="item-in grid grid-cols-[1fr_auto] items-center gap-2 md:grid-cols-[1fr_130px_auto]">
          <select
            id={`${idPrefix}-m-${r.id}`}
            aria-label={`Método de pago ${i + 1}`}
            value={r.method}
            onChange={(e) => update(r.id, { method: e.target.value as PaymentMethod })}
            className="h-12 rounded-xl border border-border bg-surface px-3 text-base text-text hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)] focus:outline-none max-md:col-span-2 md:h-[42px] md:rounded-control md:text-body-sm"
          >
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <IntInput
            money
            value={r.amount}
            onChange={(n) => update(r.id, { amount: n })}
            aria-label={`Monto del pago ${i + 1}`}
            placeholder="$ 0"
            className="h-12 text-base md:h-[42px] md:text-body-sm"
          />
          <button
            type="button"
            aria-label={`Quitar pago ${i + 1}`}
            onClick={() => onChange(rows.filter((x) => x.id !== r.id))}
            className="del-btn flex h-10 w-10 items-center justify-center rounded-control text-danger-600 hover:bg-danger-50"
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>
      ))}
      {rows.length === 0 && (
        <p className="text-[13px] text-text-muted">{emptyText}</p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" onClick={add} className={`${linkBtn} addc`}>
          <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden />
          Agregar pago
        </button>
        {payment.rest > 0 && hasItems && (
          <button type="button" onClick={fillRest} className={linkBtn}>
            Cobrar el resto ({formatMoney(payment.rest)})
          </button>
        )}
      </div>
      <dl className="m-0 flex flex-col gap-1.5 border-t border-ink-100 pt-3 text-body-sm">
        {showTotal && (
          <div className="flex justify-between">
            <dt className="text-text-muted">Total</dt>
            <dd className="m-0 font-semibold tabular-nums">{formatMoney(total)}</dd>
          </div>
        )}
        <div className="flex justify-between">
          <dt className="text-text-muted">Cobrado</dt>
          <dd className="m-0 font-semibold tabular-nums">{formatMoney(payment.paid)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-text-muted">{showTotal ? 'Saldo' : 'Saldo pendiente'}</dt>
          <dd className={`m-0 font-semibold tabular-nums ${payment.rest > 0 ? 'text-warning-700' : 'text-success-700'}`}>{formatMoney(payment.rest)}</dd>
        </div>
      </dl>
      {payment.over > 0 && (
        <p role="alert" className="shake rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-[13px] font-medium text-danger-700">
          Los cobros superan {overLabel === 'total' ? 'el total' : `la ${overLabel}`} por {formatMoney(payment.over)}. Corregí los montos.
        </p>
      )}
    </div>
  )
}
