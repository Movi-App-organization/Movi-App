import { describe, expect, it } from 'vitest'
import { addSaleLine, applyRounding, computePayment, computeTotals, discountAmount, normalizePhone, phoneError, roundTarget } from './sales/new/saleMath'
import { buildReason, computeReturn, layerCredit, mulDivFloor, replacementNet, splitPayments } from './returns/returnMath'
import type { SaleLine, SaleVariant } from '../types/sales'
import type { SaleDetail } from '../types/returns'

const v = (id: number, price: number, stock = 10): SaleVariant => ({ variantId: id, productName: 'P', label: '', code: 'C', stock, price })
const line = (price: number, quantity: number, discount: SaleLine['discount'] = { type: 'amount', value: 0 }): SaleLine => ({
  ...v(1, price),
  quantity,
  discount,
})

describe('saleMath', () => {
  it('descuentos: % truncado, monto fijo, tope en la base', () => {
    expect(discountAmount(999, { type: 'percent', value: 10 })).toBe(99)
    expect(discountAmount(1000, { type: 'amount', value: 5000 })).toBe(1000)
    expect(discountAmount(1000, { type: 'percent', value: 150 })).toBe(1000)
    expect(discountAmount(0, { type: 'percent', value: 10 })).toBe(0)
  })
  it('totales con descuento por ítem y general', () => {
    const t = computeTotals([line(1000, 2, { type: 'percent', value: 10 }), line(500, 1)], { type: 'amount', value: 100 })
    expect(t).toMatchObject({ subtotal: 2500, itemDiscount: 200, generalDiscount: 100, total: 2200, units: 3 })
  })
  it('redondeo a la centena', () => {
    expect(roundTarget(2234)).toBe(2200)
    expect(roundTarget(2200)).toBeNull()
    expect(roundTarget(99)).toBeNull()
    const t = computeTotals([line(2234, 1)], { type: 'amount', value: 0 })
    expect(applyRounding(t, 2200)).toEqual({ type: 'amount', value: 34 })
  })
  it('pago: pagada, parcial, sin pago', () => {
    const p = (amount: number) => [{ id: 'a', method: 'cash' as const, amount }]
    expect(computePayment(1000, p(1000)).status).toBe('paid')
    expect(computePayment(1000, p(400))).toMatchObject({ rest: 600, status: 'partial' })
    expect(computePayment(1000, [])).toMatchObject({ rest: 1000, status: 'pending' })
    expect(computePayment(1000, p(1200)).over).toBe(200)
  })
  it('teléfono y agregar línea', () => {
    expect(normalizePhone(' 261 555-1234 ')).toBe('2615551234')
    expect(phoneError('')).not.toBeNull()
    expect(phoneError('2615551234')).toBeNull()
    expect(phoneError('12')).not.toBeNull()
    const once = addSaleLine([], v(1, 100))
    expect(addSaleLine(once, v(1, 100))[0].quantity).toBe(2)
  })
})

const sale: SaleDetail = {
  id: 1, number: 'V-1', customerName: 'x', createdAt: '2026-09-02T12:00:00Z', units: 3, status: 'active',
  paymentStatus: 'paid', deliveryStatus: 'delivered', balance: 0, total: 2700, subtotal: 3000,
  lines: [{ variantId: 1, productName: 'P', label: '', code: 'C', quantity: 3, returned: 0, lineTotal: 3000, layers: [{ quantity: 3, unitPrice: 1000, lineTotal: 3000 }] }],
}

describe('returnMath', () => {
  it('mulDivFloor no pierde precisión y trunca', () => {
    expect(mulDivFloor(10, 3, 4)).toBe(7)
    expect(mulDivFloor(9_000_000_000, 9_000_000_000, 9_000_000_000)).toBe(9_000_000_000)
    expect(mulDivFloor(0, 3, 4)).toBe(0)
    expect(mulDivFloor(1, 1, 0)).toBe(0)
  })
  it('crédito por unidad con el descuento general, floor por unidad', () => {
    expect(layerCredit(sale.lines[0].layers[0], sale)).toBe(900)
    expect(layerCredit({ quantity: 3, unitPrice: 1000, lineTotal: 1000 }, { total: 999, subtotal: 1000 })).toBe(333)
  })
  it('devolución simple y cambio', () => {
    expect(computeReturn({ sale, qty: { '1': 2 }, exchange: false, replacement: [], keepDiscount: false })).toMatchObject({ credit: 1800, refund: 1800, charge: 0, units: 2 })
    const r = computeReturn({ sale, qty: { '1': 1 }, exchange: true, replacement: [{ price: 2000, quantity: 1 } as never], keepDiscount: false })
    expect(r).toMatchObject({ credit: 900, charge: 1100, refund: 0 })
    expect(replacementNet(2000, 900, 1000)).toBe(1800)
    expect(replacementNet(2000, 900, 0)).toBe(2000)
  })
  it('motivo y reparto de pagos', () => {
    expect(buildReason('Otro', 'detalle')).toBe('Otro · detalle')
    expect(buildReason('Talle incorrecto', '')).toBe('Talle incorrecto')
    expect(splitPayments(1000, [{ id: 'a', method: 'cash', amount: 400 }])).toEqual({ paid: 400, rest: 600, over: 0 })
  })
})
