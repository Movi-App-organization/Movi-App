import { zodResolver } from '@hookform/resolvers/zod'
import { Ban } from 'lucide-react'
import { useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { DialogShell } from '../../components/ui/DialogShell'
import { Field } from '../../components/ui/Field'
import { inputClass } from '../../components/ui/fieldStyles'
import { useToast } from '../../components/ui/useToast'
import { useVoidPurchasePayment } from '../../hooks/useMovementActions'
import { getErrorMessage } from '../../lib/errorMessage'
import type { PurchaseConceptView, PurchasePaymentView } from '../../types/movement-detail'
import { formatMoney } from '../../utils/format'
import { useShake } from '../stock/shared/useShake'

const schema = z.object({
  reason: z.string().trim().min(3, 'Escribí el motivo (mínimo 3 letras) para poder anular.').max(255, 'Máximo 255 caracteres.'),
})
type Values = z.infer<typeof schema>

export function VoidPurchasePaymentDialog({
  movementId,
  concept,
  payment,
  onClose,
}: {
  movementId: string | number
  concept: PurchaseConceptView
  payment: PurchasePaymentView
  onClose: () => void
}) {
  const uid = useId()
  const toast = useToast()
  const mutation = useVoidPurchasePayment(movementId)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { reason: '' } })
  const [attempt, setAttempt] = useState(0)
  const error = form.formState.errors.reason?.message
  const shake = useShake<HTMLDivElement>(Boolean(error), attempt)

  const submit = form.handleSubmit(
    async (values) => {
      try {
        await mutation.mutateAsync({ paymentId: payment.id, reason: values.reason })
        toast.show('Pago anulado', 'success')
      } catch (err) {
        toast.show(getErrorMessage(err, 'No se pudo anular. Intentá de nuevo.'), 'error')
      }
      onClose()
    },
    () => setAttempt((a) => a + 1),
  )

  return (
    <DialogShell labelledBy={`${uid}-t`} closeLabel="Volver" onClose={onClose} busy={mutation.isPending} initialFocus="container">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5 md:gap-4">
        <div className="flex gap-3">
          <span className="hidden h-[42px] w-[42px] flex-none items-center justify-center rounded-xl bg-danger-50 text-danger-600 md:flex">
            <Ban className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div className="min-w-0">
            <p id={`${uid}-t`} className="text-h2 font-bold text-text">
              ¿Anular el pago de {formatMoney(payment.amount)}?
            </p>
            <p className="mt-1 break-words text-body-sm leading-[1.45] text-ink-600">
              {concept.name} vuelve a deber ese monto. La compra y el stock no cambian.
            </p>
          </div>
        </div>

        <div ref={shake}>
          <Field label="Motivo" required error={error}>
            {(p) => (
              <input
                {...p}
                {...form.register('reason')}
                autoComplete="off"
                placeholder="Ej.: se cargó dos veces"
                className={inputClass(Boolean(error))}
              />
            )}
          </Field>
        </div>

        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <Button type="submit" variant="danger" size="lg" className="md:h-10" loading={mutation.isPending}>
            Anular pago
          </Button>
          <Button variant="secondary" size="lg" className="md:h-10" disabled={mutation.isPending} onClick={onClose}>
            Volver
          </Button>
        </div>
      </form>
    </DialogShell>
  )
}
