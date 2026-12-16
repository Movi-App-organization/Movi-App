import { Check } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { SAVE_ERROR_MESSAGE } from '../../lib/errors'
import { formatMoney } from '../../utils/format'
import type { PaymentMethod, PaymentRow } from '../../types/sales'
import { PaymentsPanel } from '../sales/new/PaymentsPanel'
import { computePayment, METHODS } from '../sales/new/saleMath'
import type { ReturnTotals } from './returnMath'

export type ReturnFailure = 'none' | 'generic' | 'stock'
export type ReturnBlock = { text: string; danger: boolean } | null

/** Crédito, reemplazo, descuento y diferencia; método de reintegro o cobro de la diferencia. */
export function ReturnSummaryBody({
  idPrefix,
  totals,
  exchange,
  showDiscount,
  payments,
  refundMethod,
  onPayments,
  onRefundMethod,
}: {
  idPrefix: string
  totals: ReturnTotals
  exchange: boolean
  showDiscount: boolean
  payments: PaymentRow[]
  refundMethod: PaymentMethod
  onPayments: (rows: PaymentRow[]) => void
  onRefundMethod: (m: PaymentMethod) => void
}) {
  const { credit, replacementSubtotal, discount, charge, refund } = totals
  const balLabel = !exchange ? 'A devolver' : charge > 0 ? 'A cobrar' : refund > 0 ? 'A devolver' : 'Sin diferencia'
  const balance = !exchange ? credit : charge > 0 ? charge : refund
  const needRefund = refund > 0
  const needCharge = exchange && charge > 0
  const split = computePayment(charge, payments)
  return (
    <div className="flex flex-col gap-3.5">
      <dl className="m-0 flex flex-col gap-2 text-body-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-text-muted">Crédito por lo devuelto</dt>
          <dd className="m-0 tabular-nums">{formatMoney(credit)}</dd>
        </div>
        {exchange && (
          <div className="flex justify-between gap-3">
            <dt className="text-text-muted">Producto de reemplazo</dt>
            <dd className="m-0 tabular-nums">{formatMoney(replacementSubtotal)}</dd>
          </div>
        )}
        {showDiscount && (
          <div className="item-in flex justify-between gap-3">
            <dt className="text-text-muted">Descuento de la venta original</dt>
            <dd className="m-0 tabular-nums text-success-700">−{formatMoney(discount)}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-3 border-t border-ink-100 pt-3">
          <dt className="font-semibold">{balLabel}</dt>
          <dd className={`m-0 text-[24px] font-extrabold leading-none tabular-nums ${needCharge ? 'text-warning-700' : 'text-text'}`} aria-live="polite">
            {formatMoney(balance)}
          </dd>
        </div>
      </dl>

      {needRefund && (
        <div className="item-in flex flex-col gap-1.5">
          <label htmlFor={`${idPrefix}-refund`} className="text-[13px] font-semibold text-ink-700">
            Cómo se reintegra
          </label>
          <select
            id={`${idPrefix}-refund`}
            value={refundMethod}
            onChange={(e) => onRefundMethod(e.target.value as PaymentMethod)}
            className="h-12 rounded-xl border border-border bg-surface px-3 text-base text-text hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)] focus:outline-none md:h-[42px] md:rounded-control md:text-body-sm"
          >
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {needCharge && (
        <div className="item-in border-t border-ink-100 pt-3.5">
          <PaymentsPanel
            idPrefix={idPrefix}
            rows={payments}
            payment={split as ReturnType<typeof computePayment>}
            total={charge}
            hasItems
            showTotal={false}
            title="Cobro de la diferencia"
            overLabel="diferencia"
            hideStatus
            emptyText="Sin cobros cargados: la venta de reemplazo queda «Debe»."
            onChange={onPayments}
          />
          {split.rest > 0 && split.paid > 0 && (
            <p className="mt-2 text-[12.5px] text-warning-700">Falta cobrar {formatMoney(split.rest)}: la venta de reemplazo queda «Debe».</p>
          )}
        </div>
      )}
    </div>
  )
}

export function ReturnConfirm({
  exchange,
  block,
  failure,
  saving,
  onConfirm,
}: {
  exchange: boolean
  block: ReturnBlock
  failure: ReturnFailure
  saving: boolean
  onConfirm: () => void
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {failure !== 'none' && (
        <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-[13px] font-medium text-danger-700">
          {failure === 'stock' ? 'El stock del reemplazo cambió y no alcanza. Revisá las filas marcadas en rojo.' : SAVE_ERROR_MESSAGE}
        </p>
      )}
      <Button
        variant="confirm"
        size="lg"
        loading={saving}
        aria-disabled={block !== null}
        onClick={onConfirm}
        icon={<Check className="h-5 w-5" strokeWidth={2.4} aria-hidden />}
        className="cta-up w-full bg-success-700 hover:bg-success-800 aria-disabled:!bg-ink-200 aria-disabled:!text-text-muted aria-disabled:shadow-none md:h-12 md:text-body"
      >
        {exchange ? 'Confirmar cambio' : 'Confirmar devolución'}
      </Button>
      {block && <p className={`text-center text-[12.5px] ${block.danger ? 'text-danger-700' : 'text-text-muted'}`}>{block.text}</p>}
    </div>
  )
}
