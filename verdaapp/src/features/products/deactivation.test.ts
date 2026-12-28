import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../auth/tokenStore'
import { deactivateProduct, updateProduct, VariantHasStockError } from '../../services/products-service'
import { memoryStorage } from '../../test/memoryStorage'
import { productBlockMessage, variantBlockMessage } from './deactivation'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const raw = (stocks: number[], active = true) => ({
  id: 5, name: 'Remera', active, categoryId: 3, categoryName: 'Remeras', variantCount: stocks.length,
  totalStock: stocks.reduce((a, b) => a + b, 0), stockStatus: 'ok', outOfStockCount: 0, minPrice: '100.00', maxPrice: '100.00',
  attributes: [{ name: 'Color', values: ['Rojo'] }],
  variants: stocks.map((stock, i) => ({ id: 9 + i, code: `c${i}`, price: '100.00', stock, active: true, values: [{ attributeName: 'Color', value: 'Rojo' }] })),
  createdAt: '2026-12-01T10:00:00.000Z', soldThisMonth: 0, history: [],
  movement: { id: 40, ref: 'P-0040', createdAt: '2026-12-01T10:00:00.000Z' },
})

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

const calls = (f: ReturnType<typeof vi.fn>) =>
  (f.mock.calls as [string, RequestInit][]).map(([url, init]) => ({
    method: init.method ?? 'GET',
    path: new URL(url).pathname.replace('/api/v1', ''),
    body: init.body ? JSON.parse(init.body as string) : undefined,
  }))

describe('baja de producto', () => {
  it('con stock 0: vuelve a pedirlo y manda active:false con el motivo', async () => {
    const f = vi.fn().mockImplementation(async () => json(200, raw([0, 0])))
    vi.stubGlobal('fetch', f)
    await expect(deactivateProduct('5', 'Discontinuado')).resolves.toEqual({ status: 'done' })
    expect(calls(f)).toEqual([
      { method: 'GET', path: '/products/5', body: undefined },
      { method: 'PATCH', path: '/products/5', body: { reason: 'Discontinuado', active: false } },
    ])
  })
  it('con stock al confirmar: no manda nada', async () => {
    const f = vi.fn().mockImplementation(async () => json(200, raw([2, 1])))
    vi.stubGlobal('fetch', f)
    await expect(deactivateProduct('5', 'Discontinuado')).resolves.toEqual({ status: 'has-stock', stock: 3 })
    expect(calls(f).map((c) => c.method)).toEqual(['GET'])
  })
  it('si ya estaba dado de baja no repite la edición', async () => {
    const f = vi.fn().mockImplementation(async () => json(200, raw([0], false)))
    vi.stubGlobal('fetch', f)
    await expect(deactivateProduct('5', 'Discontinuado')).resolves.toEqual({ status: 'done' })
    expect(calls(f).map((c) => c.method)).toEqual(['GET'])
  })
  it('avisos de stock', () => {
    expect(productBlockMessage(0)).toBeNull()
    expect(productBlockMessage(3)).toBe('Para dar de baja el producto, el stock tiene que estar en 0. Hoy tiene 3 unidades.')
    expect(productBlockMessage(1)).toContain('Hoy tiene 1 unidad.')
  })
})

describe('baja de variante', () => {
  it('con stock guardado, avisa', () => {
    expect(variantBlockMessage(4, 2)).toBe('Para dar de baja la variante, el stock tiene que estar en 0. Hoy tiene 4 unidades.')
  })
  it('la última activa no se puede', () => {
    expect(variantBlockMessage(0, 0)).toContain('"Dar de baja" del producto')
    expect(variantBlockMessage(0, 1)).toBeNull()
  })
  it('si al guardar la variante ya tiene stock, no manda el PATCH', async () => {
    const f = vi.fn().mockImplementation(async () => json(200, raw([0, 7])))
    vi.stubGlobal('fetch', f)
    const attempt = updateProduct('5', { reason: 'Baja', variants: [{ id: 10, active: false }] })
    await expect(attempt).rejects.toEqual(new VariantHasStockError(7, 10))
    expect(calls(f).map((c) => c.method)).toEqual(['GET'])
  })
})

describe('pedido con alta, baja y reactivación de variante', () => {
  const attributes = [{ id: 1, name: 'Color', values: [{ id: 100, value: 'Rojo' }] }]

  it('usa el valor existente aunque cambie mayúscula o tilde, y crea una sola vez el nuevo', async () => {
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname
      if (path.endsWith('/attributes')) return json(200, attributes)
      if (path.endsWith('/attributes/1/values')) return json(201, { id: 101, attributeId: 1, value: 'Verde' })
      return json(200, init.method === 'PATCH' ? raw([0]) : raw([0, 0]))
    })
    vi.stubGlobal('fetch', f)
    await updateProduct('5', {
      reason: 'Cambios',
      variants: [{ id: 9, active: false }, { id: 12, active: true }],
      add: [
        { values: { Color: ' rójo ' }, price: 200, cost: 90 },
        { values: { Color: 'Verde' }, price: 200, cost: 90 },
        { values: { Color: 'verde' }, price: 200, cost: 90 },
      ],
    })
    const posts = calls(f).filter((c) => c.method === 'POST')
    expect(posts).toEqual([{ method: 'POST', path: '/attributes/1/values', body: { value: 'Verde' } }])
    expect(calls(f).at(-1)?.body).toEqual({
      reason: 'Cambios',
      variants: {
        update: [{ id: 9, active: false }, { id: 12, active: true }],
        add: [
          { valueIds: [100], price: 200, cost: 90 },
          { valueIds: [101], price: 200, cost: 90 },
          { valueIds: [101], price: 200, cost: 90 },
        ],
      },
    })
  })
})
