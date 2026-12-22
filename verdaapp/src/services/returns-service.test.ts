import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { ApiError, NetworkError } from '../lib/api'
import { readInsufficientStock } from '../lib/apiErrors'
import { isUnconfirmed } from '../lib/saveFeedback'
import { memoryStorage } from '../test/memoryStorage'
import { createReturn, getSale, isReturnExceeded, searchSales } from './returns-service'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

const payload = {
  saleId: 7,
  items: [{ variantId: '3', quantity: 1, damaged: false }],
  reason: 'Talle incorrecto',
  resolution: 'exchange' as const,
  exchange: { items: [{ variantId: '9', quantity: 1 }], payments: [{ method: 'cash' as const, amount: 144 }], applyOriginalDiscount: true },
}

describe('searchSales', () => {
  it('pide ventas activas con q y limit, y convierte montos a pesos', async () => {
    const f = vi.fn().mockImplementation(() =>
      Promise.resolve(json(200, { items: [{ id: 1, number: 'V-0001', customerName: 'Juana', createdAt: 'z', units: 4, status: 'active', paymentStatus: 'paid', deliveryStatus: 'delivered', balance: '0.00', total: '333.00' }] })),
    )
    vi.stubGlobal('fetch', f)
    const rows = await searchSales({ q: 'juana', limit: 25 })
    const url = new URL((f.mock.calls[0] as [string])[0])
    expect(url.pathname).toBe('/api/v1/sales')
    expect(Object.fromEntries(url.searchParams)).toEqual({ status: 'active', limit: '25', q: 'juana' })
    expect(rows[0]).toMatchObject({ number: 'V-0001', units: 4, total: 333, balance: 0 })
  })

  it('sin búsqueda no manda q', async () => {
    const f = vi.fn().mockImplementation(() => Promise.resolve(json(200, { items: [] })))
    vi.stubGlobal('fetch', f)
    await searchSales({ q: '', limit: 10 })
    expect(new URL((f.mock.calls[0] as [string])[0]).searchParams.has('q')).toBe(false)
  })
})

describe('getSale', () => {
  it('arma las líneas con lo ya devuelto y el estado de entrega', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
      Promise.resolve(json(200, {
        id: 7, number: 'V-0007', customerName: 'J', createdAt: 'z', status: 'active', paymentStatus: 'paid', balance: '0.00', total: '333.00', subtotal: '370.00',
        delivery: { status: 'delivered' },
        items: [{ variantId: 3, code: 'C3', productName: 'Remera', values: [{ value: 'M' }, { value: 'Negro' }], quantity: 3, unitPrice: '100.00', lineTotal: '270.00', returnedQuantity: 1 }],
      })),
    ))
    const sale = await getSale(7)
    expect(sale).toMatchObject({ deliveryStatus: 'delivered', units: 3, subtotal: 370, total: 333 })
    expect(sale.lines[0]).toEqual({ variantId: 3, productName: 'Remera', label: 'M · Negro', code: 'C3', quantity: 3, returned: 1, lineTotal: 270, layers: [{ quantity: 3, unitPrice: 100, lineTotal: 270 }] })
  })
})

describe('getSale con la misma variante en dos líneas', () => {
  it('las agrupa en una fila con una capa por línea, sin duplicar cantidades ni lo devuelto', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
      Promise.resolve(json(200, {
        id: 8, number: 'V-0008', customerName: 'J', createdAt: 'z', status: 'active', paymentStatus: 'paid', balance: '0.00', total: '240.00', subtotal: '340.00',
        delivery: { status: 'delivered' },
        items: [
          { variantId: 3, code: 'C3', productName: 'Remera', values: [{ value: 'M' }], quantity: 1, unitPrice: '100.00', lineTotal: '100.00', returnedQuantity: 1 },
          { variantId: 3, code: 'C3', productName: 'Remera', values: [{ value: 'M' }], quantity: 2, unitPrice: '120.00', lineTotal: '240.00', returnedQuantity: 1 },
          { variantId: 4, code: 'C4', productName: 'Buzo', values: [{ value: 'L' }], quantity: 1, unitPrice: '50.00', lineTotal: '50.00', returnedQuantity: 0 },
        ],
      })),
    ))
    const sale = await getSale(8)
    expect(sale.units).toBe(4)
    expect(sale.lines).toHaveLength(2)
    expect(sale.lines[0]).toEqual({
      variantId: 3, productName: 'Remera', label: 'M', code: 'C3', quantity: 3, returned: 2, lineTotal: 340,
      layers: [{ quantity: 1, unitPrice: 100, lineTotal: 100 }, { quantity: 2, unitPrice: 120, lineTotal: 240 }],
    })
    expect(sale.lines[1].variantId).toBe(4)
  })
})

describe('createReturn', () => {
  it('manda POST /sales/:id/returns con applyOriginalDiscount y devuelve los montos de la API', async () => {
    const f = vi.fn().mockImplementation(() =>
      Promise.resolve(json(201, { id: 20, number: 'D-0020', createdAt: 'z', credit: '81.00', replacementNet: '225.00', charged: '144.00', refunded: '0.00', exchangeSale: { id: 21, number: 'V-0021', total: '144.00', paidAmount: '144.00' } })),
    )
    vi.stubGlobal('fetch', f)
    const res = await createReturn(payload)
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(new URL(url).pathname).toBe('/api/v1/sales/7/returns')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({
      items: [{ variantId: 3, quantity: 1, damaged: false }],
      reason: 'Talle incorrecto',
      resolution: 'exchange',
      exchange: { items: [{ variantId: 9, quantity: 1 }], payments: [{ method: 'cash', amount: 144 }], applyOriginalDiscount: true },
    })
    expect(res).toMatchObject({ number: 'D-0020', replacementSaleNumber: 'V-0021', credit: 81, replacementNet: 225, charged: 144, collected: 144, refunded: 0 })
  })

  it('un reintegro manda el método y no manda exchange', async () => {
    const f = vi.fn().mockImplementation(() =>
      Promise.resolve(json(201, { id: 1, number: 'D-0001', createdAt: 'z', credit: '81.00', replacementNet: '0.00', charged: '0.00', refunded: '81.00', exchangeSale: null })),
    )
    vi.stubGlobal('fetch', f)
    const res = await createReturn({ saleId: 7, items: payload.items, reason: 'x y z', resolution: 'refund', refundMethod: 'cash' })
    expect(JSON.parse((f.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({
      items: [{ variantId: 3, quantity: 1, damaged: false }], reason: 'x y z', resolution: 'refund', refundMethod: 'cash',
    })
    expect(res.replacementSaleNumber).toBeUndefined()
    expect(res.refunded).toBe(81)
  })

  it('409 INSUFFICIENT_STOCK se lee con el lector único', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
      Promise.resolve(json(409, { error: { code: 'INSUFFICIENT_STOCK', message: 'Stock insuficiente', details: [{ variantId: 9, name: 'R', available: 0, requested: 1 }] } })),
    ))
    const err = await createReturn(payload).catch((e: unknown) => e)
    expect(readInsufficientStock(err)).toEqual([{ variantId: 9, name: 'R', available: 0, requested: 1 }])
  })

  it('400 RETURN_EXCEEDS_SOLD se reconoce', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
      Promise.resolve(json(400, { error: { code: 'RETURN_EXCEEDS_SOLD', message: 'Se quiere devolver más de lo vendido' } })),
    ))
    const err = await createReturn(payload).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(isReturnExceeded(err)).toBe(true)
  })

  it('corte de red al guardar = sin confirmar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const err = await createReturn(payload).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(NetworkError)
    expect(isUnconfirmed(err)).toBe(true)
  })
})
