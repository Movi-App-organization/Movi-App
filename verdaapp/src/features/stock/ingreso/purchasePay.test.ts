import { describe, expect, it } from 'vitest'
import { EMPTY_PAY, GOODS_ID, paidNow, parsePay, payError, payRows, payStatus, toPaymentPayload } from './purchasePay'

const cash = (amount: string) => ({ method: 'cash' as const, amount })

describe('pagos al cargar la compra', () => {
  const rows = payRows(30000, cash('20000'), [
    { id: 'e1', concept: 'Envío', amount: '10000', pay: cash('10000') },
    { id: 'e2', concept: 'Embalaje', amount: '12000' },
  ])

  it('suma lo pagado, lo que falta y el estado de cada concepto', () => {
    const total = rows.reduce((sum, r) => sum + r.total, 0)
    expect([paidNow(rows), total - paidNow(rows)]).toEqual([30000, 22000])
    expect(rows.map((r) => payStatus(Number(r.pay.amount), r.total))).toEqual(['partial', 'paid', 'pending'])
    expect(rows.map((r) => r.id)).toEqual([GOODS_ID, 'e1', 'e2'])
  })

  it('vacío no es error; con decimales o mayor al total, sí; un pago de más no cuenta por encima del total', () => {
    expect(payError(cash(' '), 100)).toBeUndefined()
    expect(payError(cash('100'), 100)).toBeUndefined()
    expect(payError(cash('12,5'), 100)).toBe('Monto inválido: va en pesos enteros.')
    expect(payError(cash('101'), 100)).toBe('Supera el total. Corregí el monto.')
    expect(paidNow(payRows(100, cash('500'), []))).toBe(100)
  })

  it('lo que vale $0 no aparece, y un pago roto arranca vacío', () => {
    expect(payRows(0, cash('50'), [{ id: 'e1', concept: '', amount: '' }])).toEqual([])
    expect(payRows(0, EMPTY_PAY, [{ id: 'e1', concept: ' ', amount: '10' }])[0].name).toBe('Costo sin nombre')
    for (const raw of [null, undefined, 'x', { method: 'bitcoin', amount: '1' }, { method: 'cash', amount: 1 }]) {
      expect(parsePay(raw)).toEqual(EMPTY_PAY)
    }
    expect(parsePay({ method: 'debit', amount: '10' })).toEqual({ method: 'debit', amount: '10' })
    expect(toPaymentPayload(cash('0'))).toBeUndefined()
  })
})
