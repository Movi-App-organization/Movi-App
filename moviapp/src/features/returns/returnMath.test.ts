import { describe, expect, it } from 'vitest'
import { computeReturn } from './returnMath'
import type { SaleDetail } from '../../types/returns'

// Misma venta y misma tabla que `api/test/returns-exchange.test.js`: venta de $333 sobre un subtotal
// de $370 (A ×3 con $30 de descuento de línea, B ×1; descuento general $37). Crédito por unidad de A: $81.
const sale: SaleDetail = {
  id: 1, number: 'V-0001', customerName: 'J', createdAt: '', units: 4, status: 'active', paymentStatus: 'paid',
  deliveryStatus: 'delivered', balance: 0, total: 333, subtotal: 370,
  lines: [
    { variantId: 1, productName: 'A', label: '', code: 'A', quantity: 3, returned: 0, lineTotal: 270 },
    { variantId: 2, productName: 'B', label: '', code: 'B', quantity: 1, returned: 0, lineTotal: 100 },
  ],
}
const replacement = (price: number) => [{ variantId: 9, productName: 'R', label: '', code: 'R', stock: 9, price, quantity: 1 }]
const run = (price: number, keepDiscount: boolean) =>
  computeReturn({ sale, qty: { '1': 1 }, exchange: true, replacement: replacement(price), keepDiscount })

describe('computeReturn: mismos pesos que la API', () => {
  it.each([
    { price: 250, keep: false, net: 250, charge: 169, refund: 0 },
    { price: 250, keep: true, net: 225, charge: 144, refund: 0 },
    { price: 60, keep: false, net: 60, charge: 0, refund: 21 },
    { price: 60, keep: true, net: 54, charge: 0, refund: 27 },
    { price: 81, keep: false, net: 81, charge: 0, refund: 0 },
    { price: 90, keep: true, net: 81, charge: 0, refund: 0 },
    { price: 101, keep: true, net: 90, charge: 9, refund: 0 },
  ])('reemplazo $$price, conservar=$keep → neto $net, cobrar $charge, reintegrar $refund', ({ price, keep, net, charge, refund }) => {
    const t = run(price, keep)
    expect(t.credit).toBe(81)
    expect([t.replacementNet, t.charge, t.refund]).toEqual([net, charge, refund])
  })

  it('línea que no divide exacto: 100 entre 3 unidades acredita $33 por unidad', () => {
    const s: SaleDetail = { ...sale, total: 100, subtotal: 300, lines: [{ ...sale.lines[0], lineTotal: 300 }] }
    const t = computeReturn({ sale: s, qty: { '1': 3 }, exchange: false, replacement: [], keepDiscount: true })
    expect([t.credit, t.refund]).toEqual([99, 99])
  })

  it('sin descuento general, conservar el descuento no cambia nada', () => {
    const s: SaleDetail = { ...sale, total: 370, subtotal: 370 }
    const t = computeReturn({ sale: s, qty: { '1': 1 }, exchange: true, replacement: replacement(150), keepDiscount: true })
    expect([t.credit, t.replacementNet, t.charge]).toEqual([90, 150, 60])
  })
})
