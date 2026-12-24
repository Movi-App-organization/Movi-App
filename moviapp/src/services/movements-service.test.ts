import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { ApiError } from '../lib/api'
import { memoryStorage } from '../test/memoryStorage'
import {
  addPurchasePayment,
  addSalePayment,
  buildMovementsQuery,
  getMovement,
  listMovementUsers,
  markSaleDelivered,
  voidMovement,
  voidPurchasePayment,
} from './movements-service'
import { listVoided, restoreMovement } from './trash-service'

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

const base = { q: '', type: 'all' as const, from: null, to: null, userId: null, productId: null, page: 1 }
const lastCall = (f: ReturnType<typeof vi.fn>) => {
  const [url, init] = f.mock.calls.at(-1) as [string, RequestInit]
  return { url: new URL(url), init }
}

describe('buildMovementsQuery', () => {
  it('"Todos" y cada tipo incluyen anulados', () => {
    expect(buildMovementsQuery(base).toString()).toBe('page=1&limit=30&status=all')
    const sale = buildMovementsQuery({ ...base, type: 'sale', page: 2 })
    expect(sale.get('type')).toBe('sale')
    expect(sale.get('status')).toBe('all')
    expect(sale.get('page')).toBe('2')
    expect(buildMovementsQuery({ ...base, type: 'product' }).get('type')).toBe('product')
  })
  it('"Pendientes" manda type=pending sin status; "Anulados" manda status=voided sin type', () => {
    const pending = buildMovementsQuery({ ...base, type: 'pending' })
    expect([pending.get('type'), pending.get('status')]).toEqual(['pending', null])
    const voided = buildMovementsQuery({ ...base, type: 'voided' })
    expect([voided.get('type'), voided.get('status')]).toEqual([null, 'voided'])
  })
  it('manda búsqueda, fechas, usuario y producto solo si están', () => {
    const q = buildMovementsQuery({ ...base, q: 'angela', from: '2026-12-01', to: '2026-12-18', userId: '4', productId: '9' })
    expect(Object.fromEntries(q)).toMatchObject({ q: 'angela', from: '2026-12-01', to: '2026-12-18', userId: '4', productId: '9' })
    expect(buildMovementsQuery(base).has('q')).toBe(false)
  })
})

describe('servicios de movimientos', () => {
  it('getMovement: 404 real → null; otro error se propaga', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(404, { error: { code: 'NOT_FOUND', message: 'No encontrado' } })))
    expect(await getMovement(5)).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(500, { error: { code: 'INTERNAL', message: 'x' } })))
    await expect(getMovement(5)).rejects.toBeInstanceOf(ApiError)
  })

  it('cobrar, entregar, anular y recuperar pegan a los endpoints de la API', async () => {
    const f = vi.fn().mockImplementation(() => Promise.resolve(json(200, {})))
    vi.stubGlobal('fetch', f)

    await addSalePayment(7, { method: 'cash', amount: 5000 })
    expect(lastCall(f).url.pathname).toBe('/api/v1/sales/7/payments')
    expect(JSON.parse(lastCall(f).init.body as string)).toEqual({ method: 'cash', amount: 5000 })

    await markSaleDelivered(7)
    expect([lastCall(f).url.pathname, lastCall(f).init.method]).toEqual(['/api/v1/sales/7/deliver', 'POST'])

    await voidMovement(7, { reason: 'Error' })
    expect(lastCall(f).url.pathname).toBe('/api/v1/movements/7/void')
    expect(JSON.parse(lastCall(f).init.body as string)).toEqual({ reason: 'Error' })

    await restoreMovement(7)
    expect(lastCall(f).url.pathname).toBe('/api/v1/movements/7/restore')
  })

  it('anular propaga el 409 con su código y detalles', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(409, { error: { code: 'SALE_HAS_RETURNS', message: 'Anulá primero sus devoluciones', details: [{ id: 9, ref: 'D-0009' }] } })))
    const err = await voidMovement(7, { reason: 'Error' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe('SALE_HAS_RETURNS')
    expect((err as ApiError).details).toEqual([{ id: 9, ref: 'D-0009' }])
  })

  it('usuarios y papelera se mapean a los view-models', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, [{ id: 1, name: 'Ana' }])))
    expect(await listMovementUsers()).toEqual([{ id: '1', name: 'Ana' }])

    const f = vi.fn().mockResolvedValue(json(200, { items: [], page: 2, limit: 30, total: 31 }))
    vi.stubGlobal('fetch', f)
    expect(await listVoided({ q: 'x', type: 'product', page: 2 })).toEqual({ items: [], page: 2, total: 31 })
    const { url } = lastCall(f)
    expect(url.pathname).toBe('/api/v1/movements/trash')
    expect(Object.fromEntries(url.searchParams)).toEqual({ page: '2', limit: '30', type: 'product', q: 'x' })
  })
})

describe('pagos de la compra', () => {
  it('registrar y anular pegan a las rutas de la compra con el body exacto', async () => {
    const f = vi.fn().mockImplementation(() => Promise.resolve(json(200, {})))
    vi.stubGlobal('fetch', f)

    await addPurchasePayment(58, { method: 'transfer', amount: 300, extraCostId: null })
    expect([lastCall(f).url.pathname, lastCall(f).init.method]).toEqual(['/api/v1/purchases/58/payments', 'POST'])
    expect(JSON.parse(lastCall(f).init.body as string)).toEqual({ method: 'transfer', amount: 300, extraCostId: null })

    await voidPurchasePayment(58, 4, { reason: 'Duplicado' })
    expect([lastCall(f).url.pathname, lastCall(f).init.method]).toEqual(['/api/v1/purchases/58/payments/4/void', 'POST'])
    expect(JSON.parse(lastCall(f).init.body as string)).toEqual({ reason: 'Duplicado' })
  })

  it('"Compras sin pagar" manda type=purchase_unpaid sin status', () => {
    const q = buildMovementsQuery({ ...base, type: 'purchase_unpaid' })
    expect([q.get('type'), q.get('status')]).toEqual(['purchase_unpaid', null])
  })
})
