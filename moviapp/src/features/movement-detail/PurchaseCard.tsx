import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PayStatusPill } from '../../components/ui/PayStatusPill'
import type { PurchaseConceptView, PurchasePaymentView, PurchaseView } from '../../types/movement-detail'
import { formatDateTimeMendoza } from '../../utils/dateRange'
import { formatMoney } from '../../utils/format'
import { methodLabel } from '../sales/new/saleMath'
import { PurchasePaymentDialog } from './PurchasePaymentDialog'
import { VoidPurchasePaymentDialog } from './VoidPurchasePaymentDialog'

type Open = { concept: PurchaseConceptView; payment?: PurchasePaymentView } | null

/** Pagos de la compra, por concepto. `purchase` null: compra de antes de los pagos. */
export function PurchaseCard({ movementId, purchase, voided }: { movementId: string | number; purchase: PurchaseView | null; voided: boolean }) {
  const [open, setOpen] = useState<Open>(null)
  const close = () => setOpen(null)

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-100 px-3.5 py-3.5 md:px-[18px] md:py-4">
        <h2 className="text-[15px] font-bold text-text md:text-base">Pagos de la compra</h2>
        {purchase && (
          <p className="mt-0.5 text-[13px] text-text-muted">
            Proveedor: <strong className="font-semibold text-text">{purchase.supplierName ?? 'Sin proveedor'}</strong>
          </p>
        )}
      </div>

      {!purchase ? (
        <p className="px-3.5 py-5 text-body-sm text-text-muted md:px-[18px]">Sin datos de pago: esta compra es anterior a los pagos.</p>
      ) : (
        <>
          <ul className="m-0 list-none p-0">
            {purchase.concepts.map((c) => (
              <li key={c.extraCostId ?? 'goods'} className="flex flex-col gap-2.5 border-b border-ink-100 px-3.5 py-3.5 md:px-[18px]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-body-sm font-semibold text-text">{c.name}</p>
                    <p className="mt-0.5 text-[13px] tabular-nums text-text-muted">
                      Total {formatMoney(c.amount)}
                      {c.paid > 0 && c.balance > 0 && ` · Falta ${formatMoney(c.balance)}`}
                    </p>
                  </div>
                  <PayStatusPill status={c.status} />
                </div>
                {c.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 rounded-control bg-ink-50 px-3 py-2 text-[13px] tabular-nums">
                    <div className={`min-w-0 ${p.voided ? 'text-text-muted' : 'text-ink-600'}`}>
                      <p>
                        {methodLabel(p.method)}
                        {p.voided && ' · Anulado'}
                      </p>
                      <p className="text-[12px] text-text-muted">
                        {formatDateTimeMendoza(p.at)} · {p.userName}
                      </p>
                    </div>
                    <div className="flex flex-none items-center gap-3">
                      <strong className={p.voided ? 'text-text-muted line-through' : 'text-text'}>{formatMoney(p.amount)}</strong>
                      {!voided && !p.voided && (
                        <button
                          type="button"
                          onClick={() => setOpen({ concept: c, payment: p })}
                          aria-label={`Anular el pago de ${formatMoney(p.amount)} de ${c.name}`}
                          className="h-8 font-semibold text-danger-700 hover:underline"
                        >
                          Anular
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!voided && c.balance > 0 && (
                  <Button variant="secondary" size="sm" className="h-9 self-start text-primary-700" onClick={() => setOpen({ concept: c })}>
                    Registrar pago
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <dl className="m-0 flex flex-col gap-1.5 bg-ink-50 px-3.5 py-3.5 text-body-sm tabular-nums md:px-[18px]">
            <div className="flex justify-between">
              <dt className="text-ink-600">Total de la compra</dt>
              <dd className="m-0 font-semibold">{formatMoney(purchase.total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-600">Pagado</dt>
              <dd className="m-0 font-semibold">{formatMoney(purchase.paid)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-600">Queda sin pagar</dt>
              <dd className={`m-0 font-bold ${purchase.balance > 0 ? 'text-warning-700' : 'text-success-700'}`}>{formatMoney(purchase.balance)}</dd>
            </div>
          </dl>
        </>
      )}

      {/* DialogShell es fixed: va en body porque esta tarjeta está dentro de contenedores animados y con overflow. */}
      {open &&
        createPortal(
          open.payment ? (
            <VoidPurchasePaymentDialog movementId={movementId} concept={open.concept} payment={open.payment} onClose={close} />
          ) : (
            <PurchasePaymentDialog movementId={movementId} concept={open.concept} onClose={close} />
          ),
          document.body,
        )}
    </Card>
  )
}
