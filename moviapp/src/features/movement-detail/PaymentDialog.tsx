import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId, useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Button } from '../../components/ui/Button'
import { inputClass } from '../../components/ui/fieldStyles'
import { useToast } from '../../components/ui/useToast'
import { useAddSalePayment } from '../../hooks/useMovementActions'
import { ApiError } from '../../lib/api'
import { getErrorMessage } from '../../lib/errorMessage'
import { parseApiMoney } from '../../utils/money'
import type { MovementDetail, SaleMovement } from '../../types/movement-detail'
import type { PaymentMethod } from '../../types/sales'
import { formatMoney } from '../../utils/format'
import { IntInput } from '../sales/new/IntInput'
import { METHODS } from '../sales/new/saleMath'
import { useShake } from '../stock/shared/useShake'
import { DialogShell } from '../../components/ui/DialogShell'
import { makePaymentSchema, paymentAfter } from './paymentRules'
import type { PaymentFormValues } from './paymentRules'

/** Registrar cobro: método + monto (de 1 hasta el saldo, prellenado con el saldo). */
/** `details: { balance: "134.25" }` del 400 INVALID_PAYMENT_AMOUNT, en pesos. null si falta o trae centavos. */
function balanceFromDetails(details: unknown): number | null {
  const raw = details && typeof details === 'object' ? (details as { balance?: unknown }).balance : undefined
  if (typeof raw !== 'string' && typeof raw !== 'number') return null
  try {
    return parseApiMoney(raw)
  } catch {
    return null
  }
}

export function PaymentDialog({
  detail,
  refetch,
  onClose,
}: {
  detail: SaleMovement
  refetch: () => Promise<MovementDetail | null>
  onClose: () => void
}) {
  const uid = useId()
  const toast = useToast()
  const pay = useAddSalePayment(detail.id)
  const balance = detail.balance
  const schema = useMemo(() => makePaymentSchema(balance), [balance])
  const form = useForm<PaymentFormValues>({ resolver: zodResolver(schema), defaultValues: { method: 'cash', amount: balance } })
  const [attempt, setAttempt] = useState(0)
  const [note, setNote] = useState<string | null>(null)

  const amount = useWatch({ control: form.control, name: 'amount' }) ?? 0
  const error = form.formState.errors.amount?.message
  const errRef = useShake<HTMLParagraphElement>(Boolean(error), attempt)
  const after = paymentAfter(amount, balance)

  // Si el saldo cambia (refetch tras un conflicto), el monto vuelve a prellenarse con el saldo nuevo.
  useEffect(() => {
    if (note) form.setValue('amount', balance)
  }, [balance, note, form])

  const submit = form.handleSubmit(
    async (values) => {
      setNote(null)
      try {
        await pay.mutateAsync({ method: values.method as PaymentMethod, amount: values.amount })
        toast.show(`Cobro de ${formatMoney(values.amount)} registrado`, 'success')
        onClose()
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === 'SALE_ALREADY_PAID') {
          await refetch()
          toast.show('La venta ya está pagada', 'info')
          onClose()
          return
        }
        if (err instanceof ApiError && err.status === 400 && err.code === 'INVALID_PAYMENT_AMOUNT') {
          // El saldo cambió desde que se abrió el cobro: details.balance trae el actual.
          const fresh = await refetch()
          const now = balanceFromDetails(err.details) ?? (fresh && fresh.type === 'sale' ? fresh.balance : balance)
          setNote(`El saldo cambió: ahora es ${formatMoney(now)}`)
          return
        }
        toast.show(getErrorMessage(err, 'No se pudo registrar el cobro. Intentá de nuevo.'), 'error')
      }
    },
    () => setAttempt((a) => a + 1),
  )

  return (
    <DialogShell labelledBy={`${uid}-t`} closeLabel="Volver" onClose={onClose} busy={pay.isPending}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5 md:gap-4">
        <div>
          <p id={`${uid}-t`} className="text-h2 font-bold text-text">
            Registrar cobro de <span className="font-mono">{detail.ref}</span>
          </p>
          <p className="mt-1 text-body-sm text-ink-600 tabular-nums">
            Saldo pendiente: <strong className="text-warning-700">{formatMoney(balance)}</strong>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[1fr_160px]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-m`} className="text-sm font-semibold text-ink-700 md:text-[13px]">
              Método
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
                  onChange={(n) => {
                    setNote(null)
                    field.onChange(n)
                  }}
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
        {note && (
          <p role="alert" className="warn rounded-control bg-warning-50 px-3 py-2 text-[13px] font-medium text-warning-700">
            {note}
          </p>
        )}
        {after && !error && (
          <p aria-live="polite" className="text-[13px] text-text-muted">
            {after}
          </p>
        )}

        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <Button type="submit" variant="confirm" size="lg" className="md:h-10" loading={pay.isPending}>
            Registrar cobro
          </Button>
          <Button variant="secondary" size="lg" className="md:h-10" disabled={pay.isPending} onClick={onClose}>
            Volver
          </Button>
        </div>
      </form>
    </DialogShell>
  )
}
