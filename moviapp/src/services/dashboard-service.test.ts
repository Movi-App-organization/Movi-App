import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { ApiError, NetworkError } from '../lib/api'
import { memoryStorage } from '../test/memoryStorage'
import { mapDashboard } from './dashboard-mappers'
import type { RawDashboard } from './dashboard-mappers'
import { getDashboard, getUnpaidPurchases } from './dashboard-service'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const pendingSale = {
  id: 9, ref: 'V-0009', customerName: 'Juana', paymentStatus: 'partial', deliveryStatus: 'pending', balance: '600.00', createdAt: '2026-03-10T16:00:00.000Z',
} as const

const adminRaw: RawDashboard = {
  period: { salesTotal: 17, collected: '30000.00', costsPaid: '1000.00' },
  current: {
    pendingCount: 12,
    pendingSales: [pendingSale],
    purchaseDebt: { total: '5000.00', count: 2 },
    stockValue: '90000.00',
    stockShortage: { total: 1, items: [{ variantId: 3, productId: 7, productName: 'Remera', label: 'S', stock: 0 }] },
  },
}
const sellerRaw: RawDashboard = { period: { salesTotal: 4 }, current: { pendingCount: 0, pendingSales: [] } }

const stubFetch = (body: unknown) => {
  const f = vi.fn().mockImplementation(() => Promise.resolve(json(200, body)))
  vi.stubGlobal('fetch', f)
  return f
}
const requested = (f: ReturnType<typeof stubFetch>) => new URL(f.mock.calls[0][0] as string)

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

describe('mapDashboard', () => {
  it('admin: salesTotal es cantidad de ventas; los montos, a pesos enteros', () => {
    const d = mapDashboard(adminRaw)
    expect(d.period).toEqual({ salesTotal: 17, collected: 30000, costsPaid: 1000 })
    expect(d.current.pendingCount).toBe(12)
    expect(d.current.pendingSales[0]).toEqual({ ...pendingSale, balance: 600 })
    expect(d.current.purchaseDebt).toEqual({ total: 5000, count: 2 })
    expect(d.current.stockValue).toBe(90000)
    expect(d.current.stockShortage).toEqual(adminRaw.current.stockShortage)
  })

  it('vendedor: los campos de costos no existen (no se inventan ceros)', () => {
    const d = mapDashboard(sellerRaw)
    expect(d.period).toEqual({ salesTotal: 4 })
    expect(d.current).toEqual({ pendingCount: 0, pendingSales: [] })
  })

  it('un monto con centavos falla en vez de redondear', () => {
    expect(() => mapDashboard({ ...sellerRaw, period: { salesTotal: 4, collected: '100.50' } })).toThrow()
  })
})

describe('getDashboard', () => {
  it('admin: manda period', async () => {
    const f = stubFetch(adminRaw)
    await getDashboard('week', true)
    expect(requested(f).pathname).toBe('/api/v1/dashboard')
    expect(requested(f).search).toBe('?period=week')
  })

  it('vendedor: no manda period', async () => {
    const f = stubFetch(sellerRaw)
    await getDashboard('week', false)
    expect(requested(f).search).toBe('')
  })

  it('un error de la API se propaga: no se devuelven ceros', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(json(500, { error: { code: 'INTERNAL', message: 'x' } }))))
    await expect(getDashboard('today', true)).rejects.toBeInstanceOf(ApiError)
  })

  it('red caída también se propaga', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(getDashboard('today', true)).rejects.toBeInstanceOf(NetworkError)
  })
})

describe('getUnpaidPurchases', () => {
  it('pide las 5 compras con deuda', async () => {
    const f = stubFetch({
      page: 1, limit: 5, total: 1,
      items: [{ id: 4, ref: 'C-0004', createdAt: '2026-03-10T16:00:00.000Z', purchase: { supplierName: null, total: '800.00', balance: '300.00', paymentStatus: 'partial' } }],
    })
    const items = await getUnpaidPurchases()
    expect(requested(f).search).toBe('?type=purchase_unpaid&limit=5')
    expect(items).toEqual([{ id: 4, ref: 'C-0004', createdAt: '2026-03-10T16:00:00.000Z', supplierName: null, total: 800, balance: 300 }])
  })
})
