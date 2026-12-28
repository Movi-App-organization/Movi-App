import { describe, expect, it } from 'vitest'
import { getPendingLabel, pendingItemsText } from '../utils/sales'
import { getDetailStatus, getPermissions } from './movement-detail/detailState'
import { voidEffectText } from './movement-detail/voidEffect'
import { mapMovementDetail } from '../services/movements-mappers'
import type { RawMovementDetail } from '../services/movements-mappers'
import type { SaleMovement } from '../types/movement-detail'
import { addSaleLine, canToggleBackorder, deliveryUnits, isOverStock, planAdd } from './sales/new/saleMath'
import { buildSaleBody } from '../services/sales-mappers'
import type { SaleVariant } from '../types/sales'

const v = (stock: number): SaleVariant => ({ variantId: 1, productName: 'P', label: '', code: 'C', stock, price: 100 })

describe('venta por encargo', () => {
  it('sin stock pregunta; con la fila de encargo creada, suma ahí', () => {
    expect(planAdd([], v(0))).toBe('ask')
    const lines = addSaleLine([], v(0), true)
    expect(planAdd(lines, v(0))).toBe('backorder')
    expect(addSaleLine(lines, v(0), true)[0].quantity).toBe(2)
  })

  it('agotado lo que hay, separa el resto en otra fila', () => {
    const normal = addSaleLine([], v(1))
    expect(planAdd(normal, v(1))).toBe('ask')
    const both = addSaleLine(normal, v(1), true)
    expect(both).toHaveLength(2)
    expect(deliveryUnits(both)).toEqual({ normal: 1, backorder: 1 })
    expect(both.some(isOverStock)).toBe(false)
    expect(both.every((l) => !canToggleBackorder(both, l))).toBe(true)
  })

  it('la tilde no se puede sacar si no alcanza el stock', () => {
    const lines = addSaleLine([], v(0), true)
    expect(canToggleBackorder(lines, lines[0])).toBe(false)
  })

  it('manda isBackorder solo en la fila por encargo', () => {
    const lines = addSaleLine(addSaleLine([], v(1)), v(1), true)
    const body = buildSaleBody({
      lines,
      general: { type: 'percent', value: 0 },
      customer: { name: 'A', phone: '123456' },
      deliveryStatus: 'delivered',
      payments: [],
    })
    expect(body.items).toEqual([
      { variantId: 1, quantity: 1, isBackorder: true },
      { variantId: 1, quantity: 1 },
    ])
  })

  it('etiquetas nuevas', () => {
    const base = { paymentStatus: 'paid' as const, balance: 0 }
    expect(getPendingLabel({ ...base, deliveryStatus: 'partial' })).toBe('Entrega parcial')
    expect(getPendingLabel({ ...base, deliveryStatus: 'pending', isBackorder: true })).toBe('Por encargo')
    expect(getPendingLabel({ paymentStatus: 'partial', balance: 50, deliveryStatus: 'partial' })).toMatch(/^Entrega parcial · debe/)
  })
})

describe('estados y entrega de una venta por encargo', () => {
  const raw = (status: 'partial' | 'pending', delivered: boolean): RawMovementDetail => ({
    id: 1,
    ref: 'V-0001',
    type: 'sale',
    status: 'active',
    reason: null,
    createdAt: '2026-12-28T15:00:00.000Z',
    user: { id: 1, name: 'Ana' },
    events: [
      {
        kind: 'delivered',
        user: { id: 1, name: 'Ana' },
        at: '2026-12-28T15:00:00.000Z',
        data: { items: [{ name: 'Gorra', values: [], quantity: 1 }] },
      },
    ],
    items: [],
    sale: {
      customerName: 'Carla',
      customerPhone: null,
      items: [
        { id: 10, variantId: 1, code: 'G', productName: 'Gorra', values: [], quantity: 1, unitPrice: '100.00', discount: '0.00', lineTotal: '100.00', isBackorder: false, isDelivered: delivered, stock: 0 },
        { id: 11, variantId: 2, code: 'C', productName: 'Camisa', values: [], quantity: 2, unitPrice: '100.00', discount: '0.00', lineTotal: '200.00', isBackorder: true, isDelivered: false, stock: 0 },
      ],
      subtotal: '300.00',
      discount: '0.00',
      total: '300.00',
      balance: '0.00',
      paymentStatus: 'paid',
      payments: [],
      delivery: { status, at: null },
    },
  })

  it('parcial: se puede seguir entregando y lo encargado no cuenta como salido', () => {
    const d = mapMovementDetail(raw('partial', true)) as SaleMovement
    expect(getDetailStatus(d).label).toBe('Entrega parcial')
    expect(getPermissions(d, true, null).canDeliver).toBe(true)
    expect(d.unitsAffected).toBe(1)
    expect(d.timeline[0].title).toBe('Entregado · 1 × Gorra')
    expect(voidEffectText(d)).toContain('Vuelve 1 unidad al stock.')
    expect(voidEffectText(d)).toContain('2 unidades) no vuelve')
  })

  it('texto de lo que falta', () => {
    expect(pendingItemsText([{ name: 'Camisa', quantity: 2 }])).toBe('Falta entregar: 2 × Camisa')
    expect(pendingItemsText([])).toBeNull()
  })
})
