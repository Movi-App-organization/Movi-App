import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiDownload, apiFetch } from '../lib/api'
import type { ProductFilters } from '../types/products'
import { exportMovements, searchMovements } from './movements-service'
import { exportProductHistory, exportProducts, getProducts } from './products-service'

vi.mock('../lib/api', async (original) => ({
  ...(await original<typeof import('../lib/api')>()),
  apiFetch: vi.fn(),
  apiDownload: vi.fn(),
}))

beforeEach(() => vi.mocked(apiFetch).mockResolvedValue({ items: [], page: 1, limit: 30, total: 0 }))
afterEach(() => vi.clearAllMocks())

const listPath = () => vi.mocked(apiFetch).mock.calls[0][0]
const exportPath = () => vi.mocked(apiDownload).mock.calls[0][0]
/** La query del listado sin el paginado: lo que la exportación tiene que mandar. */
const withoutPaging = (path: string) => {
  const [base, query] = path.split('?')
  const params = new URLSearchParams(query)
  params.delete('page')
  params.delete('limit')
  return `${base}/export?${params.toString()}`
}

describe('exportaciones: los mismos filtros que la pantalla', () => {
  const products: ProductFilters[] = [
    { q: '', categoryId: null, stock: null },
    { q: ' remera ', categoryId: '3', stock: 'out' },
    { q: '', categoryId: null, stock: 'inactive' },
  ]
  it.each(products)('productos %o', async (filters) => {
    await getProducts(filters)
    await exportProducts(filters)
    expect(exportPath()).toBe(withoutPaging(listPath()))
  })

  const base = { q: '', type: 'all', from: '2026-12-22', to: '2026-12-28', userId: null, productId: null } as const
  it.each([
    base,
    { ...base, type: 'voided' as const },
    { ...base, type: 'pending' as const },
    { ...base, q: 'juana', type: 'sale' as const, userId: '4', productId: '9' },
    { ...base, from: null, to: null },
  ])('movimientos %o', async (params) => {
    await searchMovements({ ...params, page: 1 })
    await exportMovements(params)
    expect(exportPath()).toBe(withoutPaging(listPath()))
  })

  it('historial de un producto', async () => {
    await exportProductHistory(9)
    expect(exportPath()).toBe('/products/9/history/export')
  })
})
