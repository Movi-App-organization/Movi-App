import { z } from 'zod'
import { formatMoney } from '../../utils/format'

export function makePaymentSchema(balance: number, emptyMessage = 'Escribí el monto cobrado.') {
  return z.object({
    method: z.enum(['cash', 'debit', 'credit', 'transfer']),
    amount: z
      .number()
      .int()
      .min(1, emptyMessage)
      .max(balance, `No puede superar el saldo de ${formatMoney(balance)}.`),
  })
}

export type PaymentFormValues = z.infer<ReturnType<typeof makePaymentSchema>>

/** "Queda pagada." / "Queda debiendo $ X." (vacío si el monto no es válido). */
export function paymentAfter(amount: number, balance: number): string {
  if (amount <= 0 || amount > balance) return ''
  return amount === balance ? 'Queda pagada.' : `Queda debiendo ${formatMoney(balance - amount)}.`
}
