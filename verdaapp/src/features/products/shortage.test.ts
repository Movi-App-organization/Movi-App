import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../auth/tokenStore'
import { getProducts } from '../../services/products-service'
import { memoryStorage } from '../../test/memoryStorage'
import { readProductFilters } from './filters'
import { ShortageSummary } from './ShortageSummary'

const body = { items: [], page: 1, limit: 30, total: 2, shortageCount: 5, totals: { products: 3, variants: 6, units: 9 } }

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

describe('stock=low', () => {
  it('se lee de la URL; stock=out se mantiene', () => {
    expect(readProductFilters(new URLSearchParams('stock=low'), true).stock).toBe('low')
    expect(readProductFilters(new URLSearchParams('stock=out'), true).stock).toBe('out')
    expect(readProductFilters(new URLSearchParams('stock=agotado'), true).stock).toBe('out')
  })

  it('se manda a la API y vuelve shortageCount', async () => {
    const f = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', f)
    const page = await getProducts({ q: '', categoryId: null, stock: 'low' })
    expect(new URL(f.mock.calls[0][0] as string).searchParams.get('stock')).toBe('low')
    expect(page.shortageCount).toBe(5)
  })

  it('cuenta variantes y productos', () => {
    const text = (shortageCount: number, products: number) => renderToStaticMarkup(createElement(ShortageSummary, { shortageCount, products }))
    expect(text(5, 2)).toContain('5 variantes con falta de stock en 2 productos')
    expect(text(1, 1)).toContain('1 variante con falta de stock en 1 producto<')
  })
})
