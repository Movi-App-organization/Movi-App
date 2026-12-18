import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { ApiError, NetworkError } from '../lib/api'
import { memoryStorage } from '../test/memoryStorage'
import { mapDashboard } from './dashboard-mappers'
import type { RawDashboard } from './dashboard-mappers'
import { getDashboard } from './dashboard-service'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const raw: RawDashboard = {
  soldToday: '32130.00',
  salesToday: 2,
  pendingCount: 12,
  outOfStockCount: 3,
  pendingSales: [
    { id: 9, ref: 'V-0009', customerName: 'Juana', paymentStatus: 'partial', deliveryStatus: 'pending', balance: '600.00', createdAt: '2026-03-10T16:00:00.000Z' },
  ],
  recentMovements: [
    {
      id: 9, ref: 'V-0009', type: 'sale', status: 'active', detail: 'Remera · S', amount: '1000.00', units: 1, userName: 'Ana',
      createdAt: '2026-03-10T16:00:00.000Z', customerName: 'Juana', paymentStatus: 'partial', deliveryStatus: 'pending', balance: '600.00',
    },
    {
      id: 8, ref: 'D-0008', type: 'return', status: 'voided', detail: 'Buzo', amount: '-100.00', units: 1, userName: 'Ana',
      createdAt: '2026-03-10T15:00:00.000Z', customerName: null, paymentStatus: null, deliveryStatus: null, balance: null,
    },
  ],
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

describe('mapDashboard', () => {
  it('montos a pesos enteros y filas con la forma del historial', () => {
    const d = mapDashboard(raw)
    expect(d).toMatchObject({ soldToday: 32130, salesToday: 2, pendingCount: 12, outOfStockCount: 3 })
    expect(d.pendingSales[0]).toEqual({ id: 9, ref: 'V-0009', customerName: 'Juana', paymentStatus: 'partial', deliveryStatus: 'pending', balance: 600, createdAt: '2026-03-10T16:00:00.000Z' })
    expect(d.recentMovements.map((m) => [m.ref, m.amount, m.status])).toEqual([['V-0009', 1000, 'active'], ['D-0008', -100, 'voided']])
    expect(d.recentMovements[0].detail).toBe('Juana · Remera · S')
  })

  it('un monto con centavos falla en vez de redondear', () => {
    expect(() => mapDashboard({ ...raw, soldToday: '100.50' })).toThrow()
  })
})

describe('getDashboard', () => {
  it('pide GET /dashboard y devuelve el resumen', async () => {
    const f = vi.fn().mockImplementation(() => Promise.resolve(json(200, raw)))
    vi.stubGlobal('fetch', f)
    const d = await getDashboard()
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(new URL(url).pathname).toBe('/api/v1/dashboard')
    expect(init.method ?? 'GET').toBe('GET')
    expect(d.soldToday).toBe(32130)
  })

  it('un error de la API se propaga: no se devuelven ceros', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(json(500, { error: { code: 'INTERNAL', message: 'x' } }))))
    await expect(getDashboard()).rejects.toBeInstanceOf(ApiError)
  })

  it('red caída también se propaga', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(getDashboard()).rejects.toBeInstanceOf(NetworkError)
  })
})
