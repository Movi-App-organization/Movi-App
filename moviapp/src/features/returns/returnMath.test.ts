import { describe, expect, it } from 'vitest'
import { computeReturn, lineCredit, maxReturnable, saleHasDiscount } from './returnMath'
import type { SaleDetail } from '../../types/returns'

// Misma venta y misma tabla que `api/test/returns-exchange.test.js`: venta de $333 sobre un subtotal
// de $370 (A ×3 con $30 de descuento de línea, B ×1; descuento general $37). Crédito por unidad de A: $81
// sobre $100 de lista; el de B, $90 sobre $100. El reemplazo hereda el descuento DE LO DEVUELTO:
// neto = piso(subtotal del reemplazo × crédito ÷ lista de lo devuelto).
const line = (variantId: number, quantity: number, unitPrice: number, lineTotal: number, returned = 0): SaleDetail['lines'][number] => ({
  variantId, productName: String(variantId), label: '', code: String(variantId), quantity, returned, lineTotal,
  layers: [{ quantity, unitPrice, lineTotal }],
})
const sale: SaleDetail = {
  id: 1, number: 'V-0001', customerName: 'J', createdAt: '', units: 4, status: 'active', paymentStatus: 'paid',
  deliveryStatus: 'delivered', balance: 0, total: 333, subtotal: 370,
  lines: [
    line(1, 3, 100, 270),
    line(2, 1, 100, 100),
  ],
}
const replacement = (price: number) => [{ variantId: 9, productName: 'R', label: '', code: 'R', stock: 9, price, quantity: 1 }]
const run = (qty: Record<string, number>, price: number, keepDiscount: boolean, s: SaleDetail = sale) =>
  computeReturn({ sale: s, qty, exchange: true, replacement: replacement(price), keepDiscount })

describe('computeReturn: mismos pesos que la API', () => {
  it.each([
    { price: 250, keep: false, net: 250, charge: 169, refund: 0 },
    { price: 250, keep: true, net: 202, charge: 121, refund: 0 },
    { price: 60, keep: false, net: 60, charge: 0, refund: 21 },
    { price: 60, keep: true, net: 48, charge: 0, refund: 33 },
    { price: 81, keep: false, net: 81, charge: 0, refund: 0 },
    { price: 81, keep: true, net: 65, charge: 0, refund: 16 },
    { price: 90, keep: true, net: 72, charge: 0, refund: 9 },
    { price: 101, keep: true, net: 81, charge: 0, refund: 0 },
  ])('devuelve 1 A, reemplazo $$price, conservar=$keep → neto $net, cobrar $charge, reintegrar $refund', ({ price, keep, net, charge, refund }) => {
    const t = run({ '1': 1 }, price, keep)
    expect(t.credit).toBe(81)
    expect(t.listReturned).toBe(100)
    expect([t.replacementNet, t.charge, t.refund]).toEqual([net, charge, refund])
  })

  it.each<{ name: string; qty: Record<string, number>; credit: number; list: number; net: number; charge: number }>([
    { name: '1 B (solo descuento general)', qty: { '2': 1 }, credit: 90, list: 100, net: 225, charge: 135 },
    { name: '2 A', qty: { '1': 2 }, credit: 162, list: 200, net: 202, charge: 40 },
    { name: '1 A + 1 B', qty: { '1': 1, '2': 1 }, credit: 171, list: 200, net: 213, charge: 42 },
  ])('la proporción es la de lo devuelto: $name, reemplazo $250 → neto $net, cobrar $charge', ({ qty, credit, list, net, charge }) => {
    const t = run(qty, 250, true)
    expect([t.credit, t.listReturned, t.replacementNet, t.charge]).toEqual([credit, list, net, charge])
  })

  it('hereda el descuento de producto: venta con solo descuento de línea', () => {
    const s: SaleDetail = { ...sale, total: 150, subtotal: 150, lines: [line(1, 2, 100, 150)] }
    const t = run({ '1': 1 }, 200, true, s)
    expect([t.credit, t.replacementNet, t.charge]).toEqual([75, 150, 75])
    expect(saleHasDiscount(s)).toBe(true)
  })

  it('ejemplo: $16.990 con $15.343 de crédito, reemplazo $15.000 → neto $13.545, reintegra $1.798', () => {
    const s: SaleDetail = { ...sale, total: 15343, subtotal: 16990, lines: [line(1, 1, 16990, 16990)] }
    const t = run({ '1': 1 }, 15000, true, s)
    expect([t.credit, t.replacementNet, t.charge, t.refund]).toEqual([15343, 13545, 0, 1798])
  })

  it('caso del navegador: crédito $15.343 sobre $16.990, reemplazo $17.000 → neto $15.352, cobrar $9', () => {
    const s: SaleDetail = { ...sale, total: 15343, subtotal: 16990, lines: [line(1, 1, 16990, 16990)] }
    const t = run({ '1': 1 }, 17000, true, s)
    expect([t.replacementNet, t.charge]).toEqual([15352, 9])
  })

  it('línea que no divide exacto: 100 entre 3 unidades acredita $33 por unidad', () => {
    const s: SaleDetail = { ...sale, total: 100, subtotal: 300, lines: [line(1, 3, 100, 300)] }
    const t = computeReturn({ sale: s, qty: { '1': 3 }, exchange: false, replacement: [], keepDiscount: true })
    expect([t.credit, t.refund]).toEqual([99, 99])
  })

  it('sin descuento, conservar el descuento no cambia nada', () => {
    const s: SaleDetail = { ...sale, total: 400, subtotal: 400, lines: [line(1, 3, 100, 300), line(2, 1, 100, 100)] }
    const t = run({ '1': 1 }, 150, true, s)
    expect([t.credit, t.replacementNet, t.charge]).toEqual([100, 150, 50])
    expect(saleHasDiscount(s)).toBe(false)
  })

  it('sin precio de lista (0) no hay proporción: el neto es el subtotal del reemplazo', () => {
    const s: SaleDetail = { ...sale, total: 0, subtotal: 0, lines: [line(1, 3, 0, 0)] }
    expect(run({ '1': 1 }, 100, true, s).replacementNet).toBe(100)
  })

  describe('cambio por la misma variante: precio de la venta original', () => {
    const sold1699 = (): SaleDetail => ({ ...sale, total: 15343, subtotal: 16990, lines: [line(1, 1, 16990, 16990)] })
    const same = (price: number, quantity = 1) => [{ variantId: 1, productName: 'A', label: '', code: 'A', stock: 9, price, quantity }]

    it('caso de verificación: vendida a $16.990 (crédito $15.343), hoy $17.000, con descuento → neto $15.343, cobrar $0', () => {
      const t = computeReturn({ sale: sold1699(), qty: { '1': 1 }, exchange: true, replacement: same(17000), keepDiscount: true })
      expect([t.replacementSubtotal, t.replacementNet, t.charge, t.refund]).toEqual([16990, 15343, 0, 0])
      expect(t.replacementParts['1']).toEqual([{ quantity: 1, unitPrice: 16990, original: true }])
    })

    it('sin conservar el descuento: reemplazo a $16.990, cobra $1.647', () => {
      const t = computeReturn({ sale: sold1699(), qty: { '1': 1 }, exchange: true, replacement: same(17000), keepDiscount: false })
      expect([t.replacementNet, t.charge]).toEqual([16990, 1647])
    })

    it('si el precio de hoy bajó, igual usa el de la venta', () => {
      const t = computeReturn({ sale: sold1699(), qty: { '1': 1 }, exchange: true, replacement: same(15000), keepDiscount: true })
      expect([t.replacementSubtotal, t.replacementNet, t.charge]).toEqual([16990, 15343, 0])
    })

    it('otra variante: precio de hoy', () => {
      const other = [{ variantId: 9, productName: 'X', label: '', code: 'X', stock: 9, price: 17000, quantity: 1 }]
      const t = computeReturn({ sale: sold1699(), qty: { '1': 1 }, exchange: true, replacement: other, keepDiscount: false })
      expect(t.replacementParts['9']).toEqual([{ quantity: 1, unitPrice: 17000, original: false }])
      expect(t.replacementSubtotal).toBe(17000)
    })

    it('más unidades que las devueltas: 1 a $100 (venta) + 2 a $120 (hoy) = $340, cobrar $240', () => {
      const s: SaleDetail = { ...sale, total: 200, subtotal: 200, lines: [line(1, 2, 100, 200)] }
      const t = computeReturn({ sale: s, qty: { '1': 1 }, exchange: true, replacement: same(120, 3), keepDiscount: false })
      expect(t.replacementParts['1']).toEqual([
        { quantity: 1, unitPrice: 100, original: true },
        { quantity: 2, unitPrice: 120, original: false },
      ])
      expect([t.credit, t.replacementSubtotal, t.charge]).toEqual([100, 340, 240])
    })
  })

  describe('venta con la misma variante en dos líneas (reemplazo partido)', () => {
    // 1 × $100 + 2 × $120, descuento general: total $240 sobre subtotal $340 (1 u. = $70, 2 u. = $84 c/u).
    const split = (returned = 0): SaleDetail => ({
      ...sale, total: 240, subtotal: 340, units: 3,
      lines: [{ ...line(1, 3, 100, 340, returned), layers: [{ quantity: 1, unitPrice: 100, lineTotal: 100 }, { quantity: 2, unitPrice: 120, lineTotal: 240 }] }],
    })

    it('no duplica: una sola fila con la cantidad y el crédito totales', () => {
      const s = split()
      expect(s.lines).toHaveLength(1)
      expect(maxReturnable(s.lines[0])).toBe(3)
      expect(lineCredit(s.lines[0], s, 3)).toBe(70 + 84 + 84)
    })

    it('el crédito sigue el orden de las líneas, después de lo ya devuelto', () => {
      expect(lineCredit(split().lines[0], split(), 2)).toBe(70 + 84)
      expect(lineCredit(split(2).lines[0], split(2), 1)).toBe(84)
      expect(maxReturnable(split(3).lines[0])).toBe(0)
    })

    it('devuelve 2 y el reemplazo de la misma variante usa los dos precios de la venta', () => {
      const s = split()
      const repl = [{ variantId: 1, productName: 'A', label: '', code: 'A', stock: 9, price: 130, quantity: 3 }]
      const t = computeReturn({ sale: s, qty: { '1': 2 }, exchange: true, replacement: repl, keepDiscount: false })
      expect(t.replacementParts['1']).toEqual([
        { quantity: 1, unitPrice: 100, original: true },
        { quantity: 1, unitPrice: 120, original: true },
        { quantity: 1, unitPrice: 130, original: false },
      ])
      expect([t.credit, t.listReturned, t.replacementSubtotal]).toEqual([154, 220, 350])
    })
  })
})
