import { describe, expect, it } from 'vitest'
import { applyPrices, applyRounding, computeTotals, roundTarget } from '../features/sales/new/saleMath'
import type { CreateSalePayload, SaleLine } from '../types/sales'
import { buildSaleBody, mapSaleReceipt } from './sales-mappers'

const line = (variantId: number, price: number, quantity: number, discount: SaleLine['discount'] = { type: 'percent', value: 0 }): SaleLine => ({
  variantId, productName: 'Remera', label: 'M', code: `C${variantId}`, stock: 99, price, quantity, discount,
})

const payload = (over: Partial<CreateSalePayload>): CreateSalePayload => ({
  lines: [line(7, 2500, 3)],
  general: { type: 'percent', value: 0 },
  customer: { name: 'Juana', phone: '+5491155551234' },
  deliveryStatus: 'delivered',
  payments: [],
  ...over,
})

describe('buildSaleBody', () => {
  it('descuento de línea en % y general en %: montos en pesos, truncados, y expectedTotal = total de pantalla', () => {
    const lines = [line(7, 2500, 3, { type: 'percent', value: 10 }), line(8, 999, 1)]
    const general = { type: 'percent' as const, value: 5 }
    const body = buildSaleBody(payload({ lines, general }))
    // 7500 − 750 = 6750; + 999 = 7749; 5 % = 387,45 → 387; total 7362.
    expect(body.items).toEqual([{ variantId: 7, quantity: 3, discount: 750 }, { variantId: 8, quantity: 1 }])
    expect(body.discount).toBe(387)
    expect(body.expectedTotal).toBe(7362)
    expect(body.expectedTotal).toBe(computeTotals(lines, general).total)
  })

  it('el descuento de línea en $ es sobre el total de la línea, no por unidad', () => {
    const body = buildSaleBody(payload({ lines: [line(7, 100, 5, { type: 'amount', value: 50 })] }))
    expect(body.items).toEqual([{ variantId: 7, quantity: 5, discount: 50 }])
    expect(body.expectedTotal).toBe(450)
  })

  it('un descuento mayor que la línea se limita a la línea (nunca total negativo)', () => {
    const body = buildSaleBody(payload({ lines: [line(7, 100, 2, { type: 'amount', value: 999 })] }))
    expect(body.items[0].discount).toBe(200)
    expect(body.expectedTotal).toBe(0)
  })

  it('redondeo a la centena: queda como descuento general en $ y el total termina en 00', () => {
    const lines = [line(7, 2500, 3, { type: 'percent', value: 10 }), line(8, 999, 1)]
    const general = { type: 'percent' as const, value: 5 }
    const totals = computeTotals(lines, general)
    const target = roundTarget(totals.total)!
    const body = buildSaleBody(payload({ lines, general: applyRounding(totals, target) }))
    expect(target).toBe(7300)
    expect(body.discount).toBe(449)
    expect(body.expectedTotal).toBe(7300)
  })

  it('varios pagos: manda solo los de monto > 0, con su método', () => {
    const body = buildSaleBody(
      payload({ payments: [{ method: 'cash', amount: 3000 }, { method: 'transfer', amount: 2000 }, { method: 'debit', amount: 0 }] }),
    )
    expect(body.payments).toEqual([{ method: 'cash', amount: 3000 }, { method: 'transfer', amount: 2000 }])
  })

  it('venta pendiente: delivered false, sin pagos y sin discount si no hay descuento general', () => {
    const body = buildSaleBody(payload({ deliveryStatus: 'pending' }))
    expect(body.delivered).toBe(false)
    expect(body.payments).toEqual([])
    expect(body).not.toHaveProperty('discount')
    expect(body.customerName).toBe('Juana')
    expect(body.customerPhone).toBe('+5491155551234')
  })

  it('total 0: expectedTotal 0 y el descuento general cubre todo', () => {
    const body = buildSaleBody(payload({ lines: [line(7, 100, 1)], general: { type: 'percent', value: 100 } }))
    expect(body.expectedTotal).toBe(0)
    expect(body.discount).toBe(100)
    expect(body.payments).toEqual([])
  })

  it('variantId de texto (borrador viejo) sale como número', () => {
    const l = { ...line(7, 100, 1), variantId: '7' as unknown as number }
    expect(buildSaleBody(payload({ lines: [l] })).items[0].variantId).toBe(7)
  })
})

describe('applyPrices', () => {
  it('cambia solo el precio de las variantes informadas; conserva cantidad y descuento', () => {
    const lines = [line(7, 2500, 3, { type: 'percent', value: 10 }), line(8, 999, 1)]
    const next = applyPrices(lines, [{ variantId: 7, unitPrice: 3000 }])
    expect(next[0]).toMatchObject({ price: 3000, quantity: 3, discount: { type: 'percent', value: 10 } })
    expect(next[1]).toBe(lines[1])
  })

  it('compara ids como texto', () => {
    expect(applyPrices([line(7, 100, 1)], [{ variantId: '7', unitPrice: 5 }])[0].price).toBe(5)
  })
})

describe('mapSaleReceipt', () => {
  const raw = {
    id: 249, number: 'V-0249', createdAt: '2026-12-18T14:00:00.000Z', customerName: 'Juana',
    items: [
      { productName: 'Remera', values: [{ value: 'M' }, { value: 'Negro' }], quantity: 2, lineTotal: '5000.00' },
      { productName: 'Gorra', values: [], quantity: 1, lineTotal: '999.00' },
    ],
    total: '5999.00', paidAmount: '3000.00', balance: '2999.00', paymentStatus: 'partial' as const,
    delivery: { status: 'delivered' as const },
  }

  it('usa lo que guardó la API: número, ítems con valores, cobrado, total y etiqueta de pendiente', () => {
    const r = mapSaleReceipt(raw)
    expect(r.result).toEqual({ id: 249, number: 'V-0249', createdAt: '2026-12-18T14:00:00.000Z' })
    expect(r.lines).toEqual([
      { name: 'Remera · M · Negro', quantity: 2, total: 5000, isBackorder: false },
      { name: 'Gorra', quantity: 1, total: 999, isBackorder: false },
    ])
    expect(r.paid).toBe(3000)
    expect(r.total).toBe(5999)
    expect(r.pendingLabel).toMatch(/^Debe /)
  })

  it('pagada y entregada: sin etiqueta; pagada y sin entregar: "No entregado"', () => {
    expect(mapSaleReceipt({ ...raw, paymentStatus: 'paid', balance: '0.00', paidAmount: '5999.00' }).pendingLabel).toBeNull()
    expect(mapSaleReceipt({ ...raw, paymentStatus: 'paid', balance: '0.00', delivery: { status: 'pending' } }).pendingLabel).toBe('No entregado')
  })

  it('un monto con centavos falla en vez de redondearse', () => {
    expect(() => mapSaleReceipt({ ...raw, total: '5999.50' })).toThrow()
  })
})
