import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Button } from '../../components/ui/Button'
import { DialogShell } from '../../components/ui/DialogShell'
import { inputClass } from '../../components/ui/fieldStyles'
import { useToast } from '../../components/ui/useToast'
import { useAddPurchasePayment } from '../../hooks/useMovementActions'
import { getErrorMessage } from '../../lib/errorMessage'
import type { PurchaseConceptView } from '../../types/movement-detail'
import type { PaymentMethod } from '../../types/sales'
import { formatMoney } from '../../utils/format'
import { IntInput } from '../sales/new/IntInput'
import { METHODS } from '../sales/new/saleMath'
import { useShake } from '../stock/shared/useShake'
import { makePaymentSchema } from './paymentRules'
import type { PaymentFormValues } from './paymentRules'

/** Registrar un pago de la compra: medio + monto (de 1 hasta lo que falta, prellenado con lo que falta). */
export function PurchasePaymentDialog({
  movementId,
  concept,
  onClose,
}: {
  movementId: string | number
  concept: PurchaseConceptView
  onClose: () => void
}) {
  const uid = useId()
  const toast = useToast()
  const pay = useAddPurchasePayment(movementId)
  const balance = concept.balance
  const schema = useMemo(() => makePaymentSchema(balance, 'Escribí el monto pagado.'), [balance])
  const form = useForm<PaymentFormValues>({ resolver: zodResolver(schema), defaultValues: { method: 'cash', amount: balance } })
  const [attempt, setAttempt] = useState(0)

  const amount = useWatch({ control: form.control, name: 'amount' }) ?? 0
  const error = form.formState.errors.amount?.message
  const errRef = useShake<HTMLParagraphElement>(Boolean(error), attempt)
  const after =
    amount <= 0 || amount > balance
      ? ''
      : amount === balance
        ? 'Queda pagado por completo.'
        : `Va a quedar una deuda de ${formatMoney(balance - amount)}.`

  const submit = form.handleSubmit(
    async (values) => {
      try {
        await pay.mutateAsync({ method: values.method as PaymentMethod, amount: values.amount, extraCostId: concept.extraCostId })
        toast.show(`Pago de ${formatMoney(values.amount)} registrado`, 'success')
      } catch (err) {
        // Se cierra igual: así se ve el saldo actualizado antes de reintentar.
        toast.show(getErrorMessage(err, 'No se pudo registrar el pago. Intentá de nuevo.'), 'error')
      }
      onClose()
    },
    () => setAttempt((a) => a + 1),
  )

  return (
    <DialogShell labelledBy={`${uid}-t`} closeLabel="Volver" onClose={onClose} busy={pay.isPending}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5 md:gap-4">
        <div>
          <p id={`${uid}-t`} className="break-words text-h2 font-bold text-text">
            Registrar pago de {concept.name}
          </p>
          <p className="mt-1 text-body-sm text-ink-600 tabular-nums">
            Falta pagar: <strong className="text-warning-700">{formatMoney(balance)}</strong>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[1fr_160px]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-m`} className="text-sm font-semibold text-ink-700 md:text-[13px]">
              Medio de pago
            </label>
            <select id={`${uid}-m`} {...form.register('method')} className={inputClass()}>
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-a`} className="text-sm font-semibold text-ink-700 md:text-[13px]">
              Monto
            </label>
            <Controller
              control={form.control}
              name="amount"
              render={({ field }) => (
                <IntInput
                  id={`${uid}-a`}
                  money
                  value={field.value ?? 0}
                  onChange={field.onChange}
                  aria-label="Monto"
                  className={`h-12 w-full text-base md:h-[42px] md:text-body-sm ${error ? '!border-danger-500 shadow-[0_0_0_3px_var(--color-danger-100)]' : ''}`}
                />
              )}
            />
          </div>
        </div>

        {error && (
          <p ref={errRef} role="alert" className="text-[12.5px] text-danger-700">
            {error}
          </p>
        )}
        {after && !error && (
          <p aria-live="polite" className="text-[13px] text-text-muted">
            {after}
          </p>
        )}

        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <Button type="submit" variant="confirm" size="lg" className="md:h-10" loading={pay.isPending}>
            Registrar pago
          </Button>
          <Button variant="secondary" size="lg" className="md:h-10" disabled={pay.isPending} onClick={onClose}>
            Volver
          </Button>
        </div>
      </form>
    </DialogShell>
  )
}
