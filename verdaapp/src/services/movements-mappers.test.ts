import { describe, expect, it } from 'vitest'
import { formatMoney } from '../utils/format'
import { describeHistory } from '../utils/product-history'
import { MoneyFormatError } from '../utils/money'
import {
  dedupeById,
  hasMorePages,
  mapHistoryRow,
  mapMovementDetail,
  mapProductChanges,
  mapTimeline,
  mapVoidedRow,
} from './movements-mappers'
import type { RawMovementDetail, RawMovementRow, RawTrashRow } from './movements-mappers'

const row = (extra: Partial<RawMovementRow> = {}): RawMovementRow => ({
  id: 7, ref: 'V-0007', type: 'sale', status: 'active', detail: 'Remera · S +1 más', amount: '12000.00', units: 3,
  userName: 'Ana', createdAt: '2026-12-18T13:00:00.000Z', customerName: 'Juana', paymentStatus: 'partial',
  deliveryStatus: 'pending', balance: '5000.00', ...extra,
})

const noCosts = { unitCost: null, subtotalCost: null, costBefore: null, priceBefore: null, priceAfter: null, finalCost: null, finalSubtotal: null }

const base = {
  id: 7, ref: 'V-0007', status: 'active', reason: null, createdAt: '2026-12-18T13:00:00.000Z',
  user: { id: 1, name: 'Ana', role: 'admin' }, items: [], events: [{ kind: 'created', user: { id: 1, name: 'Ana' }, at: '2026-12-18T13:00:00.000Z', data: {} }],
} as const

describe('mapHistoryRow', () => {
  it('pasa los montos a pesos enteros y antepone el cliente en las ventas', () => {
    const m = mapHistoryRow(row())
    expect(m).toMatchObject({ amount: 12000, balance: 5000, paymentStatus: 'partial', deliveryStatus: 'pending', units: 3 })
    expect(m.detail).toBe('Juana · Remera · S +1 más')
  })
  it('los campos de venta vienen en null en el resto de los tipos', () => {
    const m = mapHistoryRow(row({ type: 'stock_in', amount: null, customerName: null, paymentStatus: null, deliveryStatus: null, balance: null, detail: 'Remera' }))
    expect(m).toMatchObject({ amount: null, balance: null, paymentStatus: null, detail: 'Remera' })
  })
  it('el monto de una devolución conserva el signo', () => {
    expect(mapHistoryRow(row({ type: 'return', amount: '-100.00' })).amount).toBe(-100)
  })
  it('una edición sin ajustes de stock no muestra unidades', () => {
    expect(mapHistoryRow(row({ type: 'product_edit', units: 0, amount: null })).units).toBeNull()
  })
  it('un monto con centavos falla en vez de redondear', () => {
    expect(() => mapHistoryRow(row({ amount: '99.50' }))).toThrow(MoneyFormatError)
  })
})

describe('mapVoidedRow', () => {
  it('trae motivo, quién, cuándo y el cambio de stock sin ids', () => {
    const raw: RawTrashRow = {
      ...row({ type: 'stock_in', amount: null, customerName: null, paymentStatus: null, deliveryStatus: null, balance: null }),
      voidReason: 'Error', voidedBy: 'Ana', voidedAt: '2026-12-18T14:00:00.000Z',
      stockDelta: [{ variantId: 4, name: 'Remera · S', delta: -5 }],
    }
    expect(mapVoidedRow(raw)).toMatchObject({
      voidReason: 'Error', voidedBy: 'Ana', voidedAt: '2026-12-18T14:00:00.000Z', stockDelta: [{ name: 'Remera · S', delta: -5 }],
    })
  })
})

describe('páginas', () => {
  it('hay otra página mientras falten filas', () => {
    expect(hasMorePages(1, 30, 31)).toBe(true)
    expect(hasMorePages(2, 30, 60)).toBe(false)
    expect(hasMorePages(1, 30, 0)).toBe(false)
  })
  it('descarta ids repetidos y conserva el orden', () => {
    expect(dedupeById([[{ id: 3 }, { id: 2 }], [{ id: 2 }, { id: 1 }]]).map((i) => i.id)).toEqual([3, 2, 1])
  })
})

describe('mapTimeline', () => {
  it('arma los títulos con el motivo y el monto', () => {
    const t = mapTimeline('sale', [
      { kind: 'created', user: { id: 1, name: 'Ana' }, at: 'a', data: {} },
      { kind: 'payment', user: { id: 1, name: 'Ana' }, at: 'b', data: { amount: '5000.00', status: 'active' } },
      { kind: 'delivered', user: null, at: 'c', data: {} },
      { kind: 'voided', user: { id: 1, name: 'Ana' }, at: 'd', data: { reason: 'Error' } },
      { kind: 'restored', user: { id: 1, name: 'Ana' }, at: 'e', data: { reason: null } },
    ])
    expect(t.map((e) => e.title)).toEqual(['Venta registrada', 'Cobro registrado · $ 5.000', 'Entregada', 'Anulado · «Error»', 'Recuperado'])
    expect(t[2].userName).toBe('—')
    expect(new Set(t.map((e) => e.id)).size).toBe(5)
  })
})

describe('mapMovementDetail', () => {
  it('venta: descuentos, cobros activos, estado de entrega y saldo', () => {
    const d = mapMovementDetail({
      ...base, type: 'sale',
      sale: {
        customerName: 'Juana', customerPhone: null, subtotal: '270.00', discount: '30.00', total: '240.00', balance: '40.00', paymentStatus: 'partial',
        items: [{ variantId: 1, code: 'C1', productName: 'Remera', values: [{ attributeId: 1, value: 'S' }], quantity: 3, unitPrice: '100.00', discount: '30.00', lineTotal: '270.00' }],
        payments: [
          { id: 1, method: 'cash', amount: '200.00', user: { name: 'Ana' }, createdAt: 'x', status: 'active' },
          { id: 2, method: 'cash', amount: '50.00', user: { name: 'Ana' }, createdAt: 'y', status: 'voided' },
        ],
        delivery: { status: 'pending', at: null },
      },
      activeReturns: [{ id: 9, ref: 'D-0009' }],
      originReturn: null,
    } as unknown as RawMovementDetail)
    if (d.type !== 'sale') throw new Error('tipo')
    expect(d).toMatchObject({ subtotal: 300, itemDiscounts: 30, generalDiscount: 30, total: 240, balance: 40, unitsAffected: 3, deliveredAt: null, userRole: 'admin' })
    expect(d.lines[0]).toMatchObject({ name: 'Remera · S', total: 270, discountAmount: 30, discountPercent: null })
    expect(d.payments).toHaveLength(1)
    expect(d.activeReturns).toEqual([{ id: 9, ref: 'D-0009' }])
    expect(d.originReturn).toBeUndefined()
  })

  it('venta anulada: muestra todos los cobros y los datos de la anulación', () => {
    const d = mapMovementDetail({
      ...base, type: 'sale', status: 'voided',
      voided: { at: '2026-12-18T15:00:00.000Z', by: { id: 1, name: 'Ana' }, reason: 'Error' },
      sale: {
        customerName: 'J', customerPhone: null, subtotal: '100.00', discount: '0.00', total: '100.00', balance: '100.00', paymentStatus: 'pending',
        items: [], payments: [{ id: 1, method: 'cash', amount: '100.00', user: { name: 'Ana' }, createdAt: 'x', status: 'voided' }],
        delivery: { status: 'pending', at: null },
      },
    } as unknown as RawMovementDetail)
    expect(d.voidInfo).toEqual({ reason: 'Error', userName: 'Ana', at: '2026-12-18T15:00:00.000Z' })
    if (d.type !== 'sale') throw new Error('tipo')
    expect(d.payments).toHaveLength(1)
  })

  it('el reemplazo de un cambio trae su devolución de origen', () => {
    const d = mapMovementDetail({
      ...base, type: 'sale',
      sale: { customerName: 'J', customerPhone: null, subtotal: '0.00', discount: '0.00', total: '0.00', balance: '0.00', paymentStatus: 'paid', items: [], payments: [], delivery: { status: 'delivered', at: 'z' } },
      activeReturns: [], originReturn: { id: 5, ref: 'D-0005' },
    } as unknown as RawMovementDetail)
    if (d.type !== 'sale') throw new Error('tipo')
    expect(d.originReturn).toEqual({ id: 5, ref: 'D-0005' })
    expect(d.deliveredAt).toBe('z')
  })

  it('devolución: líneas, condición, diferencia con signo y venta del cambio', () => {
    const d = mapMovementDetail({
      ...base, id: 9, ref: 'D-0009', type: 'return', reason: 'Talle',
      return: {
        resolution: 'exchange', sale: { id: 7, number: 'V-0007', customerName: 'Juana' }, credit: '100.00', refundAmount: '0.00', difference: '-20.00',
        items: [
          { variantId: 1, code: 'C1', productName: 'Remera', values: [], quantity: 2, unitCredit: '50.00', damaged: false },
          { variantId: 2, code: 'C2', productName: 'Buzo', values: [], quantity: 1, unitCredit: '10.00', damaged: true },
        ],
        exchangeSale: { id: 10, number: 'V-0010', total: '80.00' },
        replacementItems: [{ variantId: 3, code: 'C3', productName: 'Campera', values: [{ attributeId: 1, value: 'L' }], quantity: 1, unitPrice: '100.00', total: '100.00' }],
        originalDiscount: '10.00',
      },
    } as unknown as RawMovementDetail)
    if (d.type !== 'return') throw new Error('tipo')
    expect(d).toMatchObject({ credit: 100, difference: -20, replacementTotal: 100, originalDiscount: 10, resolution: 'exchange', reason: 'Talle', stockAffected: '+2 Remera · −1 Campera · L' })
    expect(d.returned.map((l) => [l.condition, l.credit])).toEqual([['good', 100], ['damaged', 10]])
    expect(d.replacement).toEqual({
      sale: { id: 10, ref: 'V-0010' },
      lines: [{ name: 'Campera · L', code: 'C3', quantity: 1, unitPrice: 100, total: 100 }],
    })
    expect(d.sale).toEqual({ id: 7, ref: 'V-0007', customerName: 'Juana' })
  })

  it('ingreso: stock antes y después; sin ellos queda null (no se inventa)', () => {
    const d = mapMovementDetail({
      ...base, type: 'stock_in',
      lines: [
        { variantId: 1, code: 'C1', name: 'Remera', values: [{ attributeId: 1, value: 'M' }], quantity: 5, stockBefore: 10, stockAfter: 15 },
        { variantId: 2, code: 'C2', name: 'Buzo', values: [], quantity: 1, stockBefore: null, stockAfter: null },
      ],
    } as unknown as RawMovementDetail)
    if (d.type !== 'stock_in') throw new Error('tipo')
    expect(d.lines).toEqual([
      { name: 'Remera · M', code: 'C1', quantity: 5, stockBefore: 10, stockAfter: 15, ...noCosts },
      { name: 'Buzo', code: 'C2', quantity: 1, stockBefore: null, stockAfter: null, ...noCosts },
    ])
    // Sin totalCost en la respuesta: es la vista del vendedor.
    expect(d.hasCosts).toBe(false)
  })

  const costLine = { variantId: 1, code: 'C1', name: 'Remera', values: [], quantity: 5, stockBefore: 10, stockAfter: 15 }

  it('ingreso con costos', () => {
    const d = mapMovementDetail({
      ...base, type: 'stock_in', totalCost: '6000.00',
      lines: [{ ...costLine, unitCost: '1200.00', subtotalCost: '6000.00', costBefore: '1000.00', priceBefore: '2000.00', priceAfter: '2500.00' }],
    } as unknown as RawMovementDetail)
    if (d.type !== 'stock_in') throw new Error('tipo')
    expect(d.lines[0]).toMatchObject({ unitCost: 1200, subtotalCost: 6000, costBefore: 1000, priceBefore: 2000, priceAfter: 2500 })
    expect([d.totalCost, d.hasCosts]).toEqual([6000, true])
  })

  it('ingreso viejo: los montos quedan en null y no se inventa un total', () => {
    const d = mapMovementDetail({
      ...base, type: 'stock_in', totalCost: null,
      lines: [{ ...costLine, unitCost: null, subtotalCost: null, costBefore: null, priceBefore: null, priceAfter: null }],
    } as unknown as RawMovementDetail)
    if (d.type !== 'stock_in') throw new Error('tipo')
    expect(d.lines[0]).toMatchObject(noCosts)
    expect([d.totalCost, d.hasCosts]).toEqual([null, true])
  })

  const purchase = (extra: Record<string, unknown>, line: Record<string, unknown> = {}) => {
    const d = mapMovementDetail({ ...base, type: 'stock_in', lines: [{ ...costLine, ...line }], ...extra } as unknown as RawMovementDetail)
    if (d.type !== 'stock_in') throw new Error('tipo')
    return d
  }

  it('compra con adicionales: costo final, cada adicional y el gasto real', () => {
    const d = purchase(
      {
        totalCost: '5000.00', extraPerUnit: '100.00', purchaseTotal: '5520.00',
        extraCosts: [{ id: 1, concept: 'Envío', amount: '500.00' }, { id: 2, concept: 'Envío', amount: '20.00' }],
      },
      { unitCost: '1000.00', finalCost: '1100.00', finalSubtotal: '5500.00' },
    )
    expect(d.lines[0]).toMatchObject({ unitCost: 1000, finalCost: 1100, finalSubtotal: 5500 })
    expect(d.extraCosts).toEqual([{ concept: 'Envío', amount: 500 }, { concept: 'Envío', amount: 20 }])
    expect([d.totalCost, d.extraPerUnit, d.purchaseTotal]).toEqual([5000, 100, 5520])
  })

  it('compra sin adicionales: la lista queda vacía', () => {
    const d = purchase({ totalCost: '5000.00', extraCosts: [], extraPerUnit: '0.00', purchaseTotal: '5000.00' })
    expect([d.extraCosts, d.extraPerUnit, d.purchaseTotal]).toEqual([[], 0, 5000])
  })

  it('compra vista por el vendedor: sin montos', () => {
    const d = purchase({})
    expect([d.hasCosts, d.extraCosts, d.extraPerUnit, d.purchaseTotal, d.lines[0].finalCost]).toEqual([false, [], null, null, null])
  })

  it('el cambio de costo se rotula y va en pesos, en el detalle y en el historial', () => {
    const change = { field: 'cost', variantLabel: 'M', before: '1000.00', after: '1200.00' }
    expect(mapProductChanges([change])).toEqual([{ field: 'Costo · M', before: formatMoney(1000), after: formatMoney(1200) }])
    expect(describeHistory({ type: 'product_edit', units: 0, changes: [change] })).toBe(`Costo M: ${formatMoney(1000)} → ${formatMoney(1200)}`)
  })

  it('egreso: lleva el motivo', () => {
    const d = mapMovementDetail({ ...base, type: 'stock_out', reason: 'Rotura', lines: [] } as unknown as RawMovementDetail)
    expect(d.type === 'stock_out' && d.reason).toBe('Rotura')
  })

  it('alta de producto: variantes con su etiqueta y stock inicial', () => {
    const d = mapMovementDetail({
      ...base, type: 'product_create', product: { id: 3, name: 'Remera' }, category: 'Remeras', attributes: 'Talle (S, M)',
      variants: [{ name: 'Remera', label: 'S', code: 'P3-1', price: '100.00', initialStock: 4 }, { name: 'Remera', label: '', code: 'P3-2', price: '120.00', initialStock: 0 }],
    } as unknown as RawMovementDetail)
    if (d.type !== 'product_create') throw new Error('tipo')
    expect(d.variants).toEqual([
      { name: 'Remera · S', code: 'P3-1', price: 100, initialStock: 4 },
      { name: 'Remera', code: 'P3-2', price: 120, initialStock: 0 },
    ])
    expect(d).toMatchObject({ category: 'Remeras', attributes: 'Talle (S, M)', product: { id: 3, name: 'Remera' } })
  })

  it('edición: cambios con rótulo y montos en pesos', () => {
    expect(
      mapProductChanges([
        { field: 'name', before: 'A', after: 'B' },
        { field: 'category', before: 'Remeras', after: null },
        { field: 'active', before: true, after: false },
        { field: 'price', variantLabel: 'S', before: '100.00', after: '150.00' },
        { field: 'stock', variantLabel: 'S', before: 3, after: 5 },
        { field: 'variantAdded', variantLabel: 'XL', before: null, after: '200.00' },
        { field: 'variantActive', variantLabel: 'M', before: true, after: false },
      ]),
    ).toEqual([
      { field: 'Nombre', before: 'A', after: 'B' },
      { field: 'Categoría', before: 'Remeras', after: '—' },
      { field: 'Estado', before: 'Activo', after: 'Inactivo' },
      { field: 'Precio · S', before: '$ 100', after: '$ 150' },
      { field: 'Stock · S', before: '3', after: '5' },
      { field: 'Variante nueva · XL', before: '—', after: 'Precio $ 200' },
      { field: 'Variante · M', before: 'Activa', after: 'Inactiva' },
    ])
  })

  it('un usuario sin rol en el negocio queda con userRole null', () => {
    const d = mapMovementDetail({ ...base, user: { id: 1, name: 'Ana', role: null }, type: 'stock_out', reason: 'x', lines: [] } as unknown as RawMovementDetail)
    expect(d.userRole).toBeNull()
  })
})

describe('compra con pagos', () => {
  const concept = (extra: Record<string, unknown>) => ({
    extraCostId: null, concept: null, amount: '1000.00', paidAmount: '400.00', balance: '600.00', paymentStatus: 'partial', payments: [], ...extra,
  })
  const pay = (id: number, status: string) => ({ id, method: 'cash', amount: '400.00', user: { name: 'Ana' }, createdAt: 'x', status })
  const stockIn = (extra: Record<string, unknown>) => {
    const d = mapMovementDetail({ ...base, type: 'stock_in', lines: [], ...extra } as unknown as RawMovementDetail)
    if (d.type !== 'stock_in') throw new Error('tipo')
    return d
  }

  it('lleva pagos activos y anulados, y oculta los conceptos en $0', () => {
    const d = stockIn({
      totalCost: '1000.00',
      purchase: {
        supplierName: 'Textil Sur', total: '1500.00', paidAmount: '400.00', balance: '1100.00',
        concepts: [
          concept({ payments: [pay(1, 'active'), pay(2, 'voided')] }),
          concept({ extraCostId: 3, concept: 'Envío', amount: '500.00', paidAmount: '0.00', balance: '500.00', paymentStatus: 'pending' }),
          concept({ extraCostId: 4, concept: 'Gratis', amount: '0.00', paidAmount: '0.00', balance: '0.00', paymentStatus: 'paid' }),
        ],
      },
    })
    expect(d.purchase).toMatchObject({ supplierName: 'Textil Sur', total: 1500, paid: 400, balance: 1100 })
    expect(d.purchase!.concepts.map((c) => [c.extraCostId, c.name, c.balance, c.status])).toEqual([
      [null, 'Mercadería', 600, 'partial'],
      [3, 'Envío', 500, 'pending'],
    ])
    expect(d.purchase!.concepts[0].payments.map((p) => [p.id, p.amount, p.voided, p.userName])).toEqual([
      [1, 400, false, 'Ana'],
      [2, 400, true, 'Ana'],
    ])
  })

  it('compra anterior a los pagos o vista por el vendedor: purchase null', () => {
    expect(stockIn({ totalCost: '1000.00', purchase: null }).purchase).toBeNull()
    expect(stockIn({}).purchase).toBeNull()
  })

  it('la línea de tiempo distingue registrado y anulado, mercadería y adicional', () => {
    const user = { id: 1, name: 'Ana' }
    const t = mapTimeline('stock_in', [
      { kind: 'purchase_payment', user, at: 'a', data: { amount: '400.00', status: 'active', concept: null } },
      { kind: 'purchase_payment', user, at: 'b', data: { amount: '50.00', status: 'voided', concept: 'Envío' } },
    ])
    expect(t.map((e) => e.title)).toEqual(['Pago registrado · $ 400 · Mercadería', 'Pago anulado · $ 50 · Envío'])
  })

  it('historial: la deuda sale de purchase.balance y sin el bloque queda null', () => {
    const buy = { type: 'stock_in' as const, customerName: null, paymentStatus: null, balance: null }
    expect(mapHistoryRow(row({ ...buy, purchase: { balance: '600.00' } })).purchaseBalance).toBe(600)
    expect(mapHistoryRow(row({ ...buy, purchase: null })).purchaseBalance).toBeNull()
    expect(mapHistoryRow(row(buy)).purchaseBalance).toBeNull()
  })
})
