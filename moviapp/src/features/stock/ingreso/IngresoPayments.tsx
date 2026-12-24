import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import { PayStatusPill } from '../../../components/ui/PayStatusPill'
import type { PayDraft } from '../../../types/stock'
import type { PaymentMethod } from '../../../types/sales'
import { formatMoney } from '../../../utils/format'
import { parsePrice } from '../../../utils/product-form'
import { METHODS } from '../../sales/new/saleMath'
import { MAX_SUPPLIER, paidNow, payError, payStatus } from './purchasePay'
import type { PayRow } from './purchasePay'

/** Paso 2: a quién se le compra y qué se paga ahora. Lo que queda vacío se paga después, desde el detalle. */
export function IngresoPayments({
  supplier,
  rows,
  readOnly,
  onSupplier,
  onPay,
}: {
  supplier: string
  rows: PayRow[]
  readOnly: boolean
  onSupplier: (value: string) => void
  onPay: (id: string, pay: PayDraft) => void
}) {
  const paid = paidNow(rows)
  const due = rows.reduce((sum, r) => sum + r.total, 0) - paid

  return (
    <section aria-label="Proveedor y pagos" className="overflow-hidden rounded-card border border-border bg-surface shadow-sh-1">
      <div className="border-b border-ink-100 px-3 py-3 md:px-[18px] md:py-3.5">
        <h2 className="text-base font-bold text-text">Proveedor y pagos</h2>
        <p className="mt-0.5 text-[13px] text-text-muted">Cargá lo que pagás hoy. El resto queda pendiente y se paga después.</p>
      </div>
      <div className="border-b border-ink-100 px-3 py-3 md:px-[18px] md:py-4">
        <label htmlFor="compra-proveedor" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
          Proveedor <span className="font-normal text-text-muted">(opcional)</span>
        </label>
        <input
          id="compra-proveedor"
          type="text"
          autoComplete="off"
          maxLength={MAX_SUPPLIER}
          placeholder="Ej.: Textil Sur"
          value={supplier}
          readOnly={readOnly}
          onChange={(e) => onSupplier(e.target.value)}
          className={inputClass()}
        />
      </div>

      <ul className="m-0 list-none p-0">
        {rows.map((r) => {
          const error = payError(r.pay, r.total)
          const amount = parsePrice(r.pay.amount) ?? 0
          const rest = r.total - amount
          return (
            <li
              key={r.id}
              className="grid grid-cols-2 items-start gap-2 border-b border-ink-100 px-3 py-3 md:grid-cols-[minmax(0,1fr)_140px_150px_92px] md:gap-3.5 md:px-[18px] md:py-3.5"
            >
              <div className="order-1 min-w-0">
                <p className="break-words text-body-sm font-semibold text-text">{r.name}</p>
                <p className="mt-0.5 text-[12.5px] tabular-nums text-text-muted">
                  Total {formatMoney(r.total)}
                  {amount > 0 && rest > 0 && ` · Falta ${formatMoney(rest)}`}
                </p>
              </div>
              <div className="order-2 flex justify-end md:order-4 md:pt-2">
                {!error && <PayStatusPill status={payStatus(amount, r.total)} />}
              </div>
              <div className="order-3 md:order-2">
                <MoneyInput
                  value={r.pay.amount}
                  onValueChange={(value) => onPay(r.id, { ...r.pay, amount: value })}
                  readOnly={readOnly}
                  aria-label={`Pago de ${r.name}`}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `pago-${r.id}` : undefined}
                  className={inputClass(Boolean(error), 'tabular-nums')}
                />
                {error && (
                  <p id={`pago-${r.id}`} role="alert" className="mt-1 text-[12px] text-danger-700">{error}</p>
                )}
                {!readOnly && amount !== r.total && (
                  <button
                    type="button"
                    onClick={() => onPay(r.id, { ...r.pay, amount: formatMoney(r.total) })}
                    className="mt-1 h-8 text-[12.5px] font-semibold text-primary-700 hover:underline"
                  >
                    Pagar todo
                  </button>
                )}
              </div>
              <div className="order-4 md:order-3">
                {r.pay.amount.trim() !== '' && (
                  <select
                    aria-label={`Medio de pago de ${r.name}`}
                    value={r.pay.method}
                    disabled={readOnly}
                    onChange={(e) => onPay(r.id, { ...r.pay, method: e.target.value as PaymentMethod })}
                    className={inputClass()}
                  >
                    {METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <dl className="m-0 flex flex-col gap-1.5 bg-ink-50 px-3 py-3 text-body-sm tabular-nums md:px-[18px] md:py-3.5">
        <div className="flex justify-between">
          <dt className="text-ink-600">Pagás ahora</dt>
          <dd className="m-0 font-semibold">{formatMoney(paid)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-600">Queda sin pagar</dt>
          <dd className={`m-0 font-bold ${due > 0 ? 'text-warning-700' : 'text-success-700'}`}>{formatMoney(due)}</dd>
        </div>
      </dl>
    </section>
  )
}
