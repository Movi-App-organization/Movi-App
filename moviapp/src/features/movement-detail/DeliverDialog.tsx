import { useId, useState } from 'react'
import { ROLES } from '../../auth/types'
import { useAuth } from '../../auth/useAuth'
import { Button, ButtonLink } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { DialogShell } from '../../components/ui/DialogShell'
import { useToast } from '../../components/ui/useToast'
import { useMarkSaleDelivered } from '../../hooks/useMovementActions'
import { ApiError } from '../../lib/api'
import { getErrorMessage } from '../../lib/errorMessage'
import type { MovementDetail, SaleLineView, SaleMovement } from '../../types/movement-detail'
import { formatMoney } from '../../utils/format'

type DeliverProps = {
  detail: SaleMovement
  refetch: () => Promise<MovementDetail | null>
  onClose: () => void
}

/** Con productos por encargo se elige qué entregar; el resto se entrega todo junto. */
export function DeliverDialog(props: DeliverProps) {
  return props.detail.lines.some((l) => l.isBackorder) ? <DeliverItemsDialog {...props} /> : <DeliverAllDialog {...props} />
}

function DeliverAllDialog({
  detail,
  refetch,
  onClose,
}: DeliverProps) {
  const toast = useToast()
  const mutation = useMarkSaleDelivered(detail.id)

  const confirm = async () => {
    try {
      await mutation.mutateAsync(undefined)
      toast.show(`${detail.ref} marcada como entregada`, 'success')
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === 'ALREADY_DELIVERED') {
        await refetch()
        toast.show('Ya estaba marcada como entregada', 'info')
        onClose()
        return
      }
      toast.show(getErrorMessage(err, 'No se pudo marcar como entregada. Intentá de nuevo.'), 'error')
    }
  }

  const debt = detail.balance > 0 ? ` Todavía debe ${formatMoney(detail.balance)}.` : ''
  return (
    <ConfirmDialog
      title={`¿Marcar ${detail.ref} como entregada?`}
      description={`${detail.customerName} se lleva los productos. Queda registrado quién la entregó y cuándo.${debt}`}
      confirmLabel="Marcar entregada"
      cancelLabel="Volver"
      confirmVariant="confirm"
      pending={mutation.isPending}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}

/** Lo encargado necesita stock; lo demás ya se descontó al vender. */
const isReady = (l: SaleLineView) => !l.isBackorder || (l.stock ?? 0) >= l.quantity

function DeliverItemsDialog({ detail, refetch, onClose }: DeliverProps) {
  const uid = useId()
  const toast = useToast()
  const mutation = useMarkSaleDelivered(detail.id)
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  // Se guarda lo destildado: así, si cambia el stock, la selección sigue valiendo.
  const [unchecked, setUnchecked] = useState<number[]>([])

  const pending = detail.lines.filter((l) => !l.isDelivered)
  const selected = pending.filter((l) => isReady(l) && !unchecked.includes(l.itemId as number))
  const missing = pending.some((l) => !isReady(l))
  const possible = pending.some(isReady)
  // Lo normal ya salió del stock al vender: solo lo encargado descuenta ahora.
  const discounts = pending.some((l) => l.isBackorder && isReady(l))
  // Con una sola línea no hay nada que elegir.
  const choose = pending.length > 1
  const toggle = (id: number) => setUnchecked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))

  const confirm = async () => {
    try {
      await mutation.mutateAsync(selected.map((l) => l.itemId as number))
      toast.show(selected.length === pending.length ? `${detail.ref} marcada como entregada` : `Entrega registrada en ${detail.ref}`, 'success')
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await refetch()
        if (err.code === 'ALREADY_DELIVERED') {
          toast.show('Ya estaba marcada como entregada', 'info')
          onClose()
          return
        }
      }
      toast.show(getErrorMessage(err, 'No se pudo marcar como entregada. Intentá de nuevo.'), 'error')
    }
  }

  return (
    <DialogShell labelledBy={`${uid}-t`} describedBy={`${uid}-d`} closeLabel="Volver" onClose={onClose} busy={mutation.isPending} initialFocus="container">
      <p id={`${uid}-t`} className="text-h2 text-text">
        ¿Marcar {detail.ref} como entregada?
      </p>
      <p id={`${uid}-d`} className="text-body-sm text-ink-600">
        {!possible
          ? 'Todavía no se pueden entregar los productos por encargo.'
          : discounts
            ? 'Se entregan los productos por encargo y se descuentan del stock.'
            : 'Estos productos ya se descontaron del stock.'}
        {possible && choose && ' Destildá lo que todavía no se lleva.'}
        {possible && detail.balance > 0 && ` ${detail.customerName} todavía debe ${formatMoney(detail.balance)}.`}
      </p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {pending.map((l) => {
          const ready = isReady(l)
          return (
            <li key={l.itemId}>
              <label
                className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 ${ready ? 'cursor-pointer border-border' : 'border-danger-200 bg-danger-50'}`}
              >
                {choose && (
                  <input
                    type="checkbox"
                    className="h-5 w-5 flex-none accent-primary-600"
                    disabled={!ready || mutation.isPending}
                    checked={ready && !unchecked.includes(l.itemId as number)}
                    onChange={() => toggle(l.itemId as number)}
                  />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-body-sm font-semibold tabular-nums text-text">
                    {l.quantity} × {l.name}
                  </span>
                  <span className="block text-[13px] tabular-nums text-text-muted">
                    {l.isBackorder ? `Por encargo · stock ${l.stock ?? 0}` : 'Ya descontado del stock'}
                  </span>
                </span>
                <span className={`whitespace-nowrap text-[12.5px] font-semibold ${ready ? 'text-success-700' : 'text-danger-700'}`}>
                  {ready ? 'Listo para entregar' : (l.stock ?? 0) > 0 ? 'No alcanza' : 'Sin stock'}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      {missing && (
        <p role="alert" className="text-[13px] text-danger-700">
          {isAdmin ? 'Falta stock para entregar. Cargá la compra primero.' : 'Falta stock para entregar. Un administrador tiene que cargar la compra primero.'}
        </p>
      )}
      {missing && isAdmin && (
        <ButtonLink to="/ingreso" variant="secondary">
          Cargar compra
        </ButtonLink>
      )}
      <div className="mt-1 flex flex-col gap-2 md:flex-row-reverse">
        {possible && (
          <Button
            variant="confirm"
            size="lg"
            className="md:h-10"
            loading={mutation.isPending}
            disabled={selected.length === 0}
            onClick={() => void confirm()}
          >
            Marcar entregada
          </Button>
        )}
        <Button variant="secondary" size="lg" className="md:h-10" disabled={mutation.isPending} onClick={onClose}>
          Volver
        </Button>
      </div>
    </DialogShell>
  )
}
