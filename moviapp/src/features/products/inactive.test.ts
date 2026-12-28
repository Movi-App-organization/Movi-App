import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../auth/tokenStore'
import { ApiError } from '../../lib/api'
import { readProductInactive, readStockNotZero } from '../../lib/apiErrors'
import { mapHistoryRow, mapTimeline, mapVoidedRow } from '../../services/movements-mappers'
import { mapProductDetail } from '../../services/products-mappers'
import { deactivateProduct, getProducts, reactivateProduct, updateProduct, VariantHasStockError } from '../../services/products-service'
import { memoryStorage } from '../../test/memoryStorage'
import { getMovementView, getTypeMeta } from '../../utils/movements'
import { voidLabels } from '../movement-detail/voidEffect'
import { stockNotZeroMessage } from './deactivation'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const raw = (stock = 0, active = true) => ({
  id: 5, name: 'Remera', active, categoryId: 3, categoryName: 'Remeras', variantCount: 1, totalStock: stock,
  stockStatus: 'ok' as const, outOfStockCount: 0, minPrice: '100.00', maxPrice: '100.00', attributes: [],
  variants: [{ id: 9, code: 'c', price: '100.00', stock, active: true, values: [] }],
  createdAt: '2026-12-01T10:00:00.000Z', soldThisMonth: 0, history: [],
  movement: { id: 40, ref: 'P-0040', createdAt: '2026-12-01T10:00:00.000Z' },
})

const notZero = (details: unknown) => json(409, { error: { code: 'STOCK_NOT_ZERO', message: 'x', details } })

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

const urls = (f: ReturnType<typeof vi.fn>) => (f.mock.calls as [string][]).map(([url]) => new URL(url))

describe('rótulos de baja y reactivación', () => {
  it('distingue baja, reactivación y edición, con su versión anulada', () => {
    expect(getTypeMeta('product_edit', false).label).toBe('Baja de producto')
    expect(getTypeMeta('product_edit', true).label).toBe('Reactivación de producto')
    expect(getTypeMeta('product_edit', null).label).toBe('Edición')
    expect(getMovementView('product_edit', 'voided', false).title).toBe('Baja de producto anulada')
    expect(getMovementView('product_edit', 'voided', true).title).toBe('Reactivación de producto anulada')
    expect(getMovementView('product_edit', 'voided').title).toBe('Edición anulada')
  })
  it('acciones y título del historial del movimiento', () => {
    expect(voidLabels('product_edit', false)).toEqual({ action: 'Anular baja', done: 'Baja anulada' })
    expect(voidLabels('product_edit', true)).toEqual({ action: 'Anular reactivación', done: 'Reactivación anulada' })
    const created = [{ kind: 'created' as const, user: { id: 1, name: 'Ana' }, at: '2026-12-01T10:00:00.000Z', data: {} }]
    expect(mapTimeline('product_edit', created, false)[0].title).toBe('Producto dado de baja')
    expect(mapTimeline('product_edit', created, true)[0].title).toBe('Producto reactivado')
  })
  it('los listados conservan productActive', () => {
    const row = {
      id: 1, ref: 'P-0001', type: 'product_edit' as const, status: 'active' as const, detail: 'Remera', amount: null,
      units: 0, userName: 'Ana', createdAt: '2026-12-01T10:00:00.000Z', customerName: null, paymentStatus: null,
      deliveryStatus: null, balance: null, productActive: false,
    }
    expect(mapHistoryRow(row).productActive).toBe(false)
    expect(mapVoidedRow({ ...row, voidReason: null, voidedBy: null, voidedAt: null, stockDelta: [] }).productActive).toBe(false)
  })
})

describe('producto inactivo', () => {
  it('el detalle trae creationVoided', () => {
    expect(mapProductDetail({ ...raw(0, false), creationVoided: true }).creationVoided).toBe(true)
    expect(mapProductDetail(raw()).creationVoided).toBe(false)
  })
  it('el filtro Inactivos pide active=false, sin filtro de stock', async () => {
    const f = vi.fn().mockImplementation(async () => json(200, { items: [], page: 1, limit: 30, total: 0, totals: { products: 0, variants: 0, units: 0 } }))
    vi.stubGlobal('fetch', f)
    await getProducts({ q: 'rem', categoryId: '3', stock: 'inactive' })
    const params = urls(f)[0].searchParams
    expect([params.get('active'), params.get('stock'), params.get('q'), params.get('categoryId')]).toEqual(['false', null, 'rem', '3'])
  })
  it('reactivar manda active:true con el motivo', async () => {
    const f = vi.fn().mockImplementation(async () => json(200, raw()))
    vi.stubGlobal('fetch', f)
    await reactivateProduct('5', 'Vuelve')
    const [, init] = f.mock.calls[0] as [string, RequestInit]
    expect([init.method, JSON.parse(init.body as string)]).toEqual(['PATCH', { reason: 'Vuelve', active: true }])
  })
  it('lee los productos de PRODUCT_INACTIVE y descarta otros 409', () => {
    const details = [{ productId: 5, name: 'Remera' }]
    expect(readProductInactive(new ApiError(409, { code: 'PRODUCT_INACTIVE', message: 'x', details: details }))).toEqual(details)
    expect(readProductInactive(new ApiError(409, { code: 'NOT_LATEST_EDIT', message: 'x', details: details }))).toEqual([])
  })
})

describe('STOCK_NOT_ZERO', () => {
  const product = { productId: 5, variantId: null, name: 'Remera', stock: 3 }
  const variant = { productId: 5, variantId: 9, name: 'Remera · S', stock: 1 }

  it('usa el aviso de stock que ya existe, de producto o de variante', () => {
    expect(stockNotZeroMessage(readStockNotZero(new ApiError(409, { code: 'STOCK_NOT_ZERO', message: 'x', details: [product] })))).toBe(
      'Para dar de baja el producto, el stock tiene que estar en 0. Hoy tiene 3 unidades.',
    )
    expect(stockNotZeroMessage([variant])).toBe('Para dar de baja la variante, el stock tiene que estar en 0. Hoy tiene 1 unidad.')
    expect(stockNotZeroMessage([])).toBeNull()
  })
  it('si la API rechaza la baja por stock, responde has-stock', async () => {
    const f = vi.fn().mockImplementation(async (_url: string, init: RequestInit) =>
      init.method === 'PATCH' ? notZero([product]) : json(200, raw(0)),
    )
    vi.stubGlobal('fetch', f)
    await expect(deactivateProduct('5', 'Baja')).resolves.toEqual({ status: 'has-stock', stock: 3 })
  })
  it('si la API rechaza la baja de una variante, avisa cuál es y cuánto tiene', async () => {
    const f = vi.fn().mockImplementation(async (_url: string, init: RequestInit) =>
      init.method === 'PATCH' ? notZero([variant]) : json(200, raw(0)),
    )
    vi.stubGlobal('fetch', f)
    await expect(updateProduct('5', { reason: 'Baja', variants: [{ id: 9, active: false }] })).rejects.toEqual(
      new VariantHasStockError(1, 9),
    )
  })
})
