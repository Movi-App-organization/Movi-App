import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { ApiError } from '../lib/api'
import { memoryStorage } from '../test/memoryStorage'
import { createProduct, getProduct, getProducts, updateProduct } from './products-service'
import { searchVariants } from './stock-service'
import { getCategories } from './categories-service'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const rawProduct = {
  id: 5, name: 'Remera', active: true, categoryId: 3, categoryName: 'Remeras', variantCount: 1, totalStock: 2,
  stockStatus: 'ok', minPrice: '100.00', maxPrice: '100.00', attributes: [],
  variants: [{ id: 9, code: '00000501', price: '100.00', stock: 2, active: true, values: [] }],
  movement: { id: 40, ref: 'P-0040', createdAt: '2026-12-01T10:00:00.000Z' },
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

const lastCall = (f: ReturnType<typeof vi.fn>) => {
  const [url, init] = f.mock.calls.at(-1) as [string, RequestInit]
  return { url, init, body: init.body ? JSON.parse(init.body as string) : undefined }
}

describe('getProducts', () => {
  it('pide productos activos, de a 30, con los filtros', async () => {
    const f = vi.fn().mockResolvedValue(json(200, { items: [], page: 2, limit: 30, total: 0, totals: { products: 0, variants: 0, units: 0 } }))
    vi.stubGlobal('fetch', f)
    await getProducts({ q: ' remera negro ', categoryId: '3', stock: 'out' }, 2)
    const { url } = lastCall(f)
    const params = new URL(url).searchParams
    expect(new URL(url).pathname).toBe('/api/v1/products')
    expect(Object.fromEntries(params)).toEqual({ page: '2', limit: '30', active: 'true', q: 'remera negro', categoryId: '3', stock: 'out' })
  })
  it('sin filtros no manda q, categoryId ni stock', async () => {
    const f = vi.fn().mockResolvedValue(json(200, { items: [], page: 1, limit: 30, total: 0, totals: { products: 0, variants: 0, units: 0 } }))
    vi.stubGlobal('fetch', f)
    await getProducts({ q: '', categoryId: null, stock: null })
    expect(Object.fromEntries(new URL(lastCall(f).url).searchParams)).toEqual({ page: '1', limit: '30', active: 'true' })
  })
})

describe('getProduct', () => {
  it('un 404 resuelve null; otro error se propaga', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(404, { error: { code: 'NOT_FOUND', message: 'x' } })))
    await expect(getProduct('5')).resolves.toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(500, { error: { code: 'INTERNAL_ERROR', message: 'x' } })))
    await expect(getProduct('5')).rejects.toBeInstanceOf(ApiError)
  })
})

describe('createProduct', () => {
  it('manda atributos y valores por nombre, con costo y sin initialStock', async () => {
    const f = vi.fn().mockResolvedValue(json(201, rawProduct))
    vi.stubGlobal('fetch', f)
    const created = await createProduct({
      name: 'Remera',
      categoryId: '3',
      attributes: [{ name: 'Talle', values: ['S', 'M'] }],
      variants: [{ values: { Talle: 'S' }, price: 100, cost: 60 }],
    })
    const { init, body } = lastCall(f)
    expect(init.method).toBe('POST')
    expect(body).toEqual({
      name: 'Remera',
      categoryId: 3,
      attributes: [{ name: 'Talle', values: ['S', 'M'] }],
      variants: [{ values: { Talle: 'S' }, price: 100, cost: 60 }],
    })
    expect(created).toEqual({ id: 5, movementRef: 'P-0040', createdAt: '2026-12-01T10:00:00.000Z' })
  })
})

describe('updateProduct', () => {
  it('manda solo lo que cambió y el stock como stockAdjustment', async () => {
    const f = vi.fn().mockResolvedValue(json(200, rawProduct))
    vi.stubGlobal('fetch', f)
    await updateProduct('5', { reason: 'Conteo', variants: [{ id: 9, stockAdjustment: -3 }] })
    const { init, body } = lastCall(f)
    expect(init.method).toBe('PATCH')
    expect(body).toEqual({ reason: 'Conteo', variants: { update: [{ id: 9, stockAdjustment: -3 }] } })
  })
  it('sin variantes cambiadas no manda variants; nunca manda code', async () => {
    const f = vi.fn().mockResolvedValue(json(200, rawProduct))
    vi.stubGlobal('fetch', f)
    await updateProduct('5', { reason: 'Nombre', name: 'Otra', categoryId: '4', variants: [] })
    expect(lastCall(f).body).toEqual({ reason: 'Nombre', name: 'Otra', categoryId: 4 })
    expect(JSON.stringify(lastCall(f).body)).not.toContain('code')
  })
})

describe('buscador de variantes y categorías', () => {
  it('GET /variants?q=&limit=20', async () => {
    const f = vi.fn().mockResolvedValue(json(200, [{ variantId: 9, productId: 5, productName: 'Remera', label: 'S', code: 'x', price: '100.00', stock: 0 }]))
    vi.stubGlobal('fetch', f)
    const res = await searchVariants('remera m')
    expect(Object.fromEntries(new URL(lastCall(f).url).searchParams)).toEqual({ q: 'remera m', limit: '20' })
    expect(res).toEqual([{ variantId: 9, productName: 'Remera', label: 'S', code: 'x', stock: 0, price: 100 }])
  })
  it('GET /categories', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, [{ id: 3, name: 'Remeras' }])))
    await expect(getCategories()).resolves.toEqual([{ id: 3, name: 'Remeras' }])
  })
})
