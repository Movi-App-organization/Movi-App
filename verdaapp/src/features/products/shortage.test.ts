import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../auth/tokenStore'
import { getProducts } from '../../services/products-service'
import type { ProductListItem } from '../../types/products'
import { memoryStorage } from '../../test/memoryStorage'
import { readProductFilters } from './filters'
import { ProductCard } from './ProductCard'
import { ProductsTable } from './ProductsTable'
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

const product: ProductListItem = {
  id: 7, name: 'Remera', category: 'Remeras', variantCount: 3, attributeSummary: [], price: 100, maxPrice: 100,
  totalStock: 12, stockStatus: 'ok', outOfStockCount: 1,
}
const low: ProductListItem = {
  ...product,
  shortageVariants: [
    { variantId: 1, label: 'S', stock: 0 },
    { variantId: 2, label: 'M', stock: 2 },
  ],
}
const views = {
  tabla: (p: ProductListItem) => createElement(ProductsTable, { items: [p] }),
  tarjeta: (p: ProductListItem) => createElement(ProductCard, { product: p }),
}

describe.each(Object.entries(views))('variantes en falta · %s', (_, view) => {
  const html = (p: ProductListItem) => renderToStaticMarkup(createElement(MemoryRouter, null, view(p)))

  it('lista cada variante con su stock y estado', () => {
    const m = html(low)
    const rows = m.match(/<li[^>]*>.*?<\/li>/g) ?? []
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('>S<')
    expect(rows[0]).toContain('0 u.')
    expect(rows[0]).toContain('Sin stock')
    expect(rows[1]).toContain('>M<')
    expect(rows[1]).toContain('2 u.')
    expect(rows[1]).toContain('Poco stock')
  })

  it('sin atributos la variante se llama "Variante única"', () => {
    expect(html({ ...product, shortageVariants: [{ variantId: 1, label: '', stock: 0 }] })).toContain('Variante única')
  })

  it('no muestra el estado general en verde; sin el filtro queda como estaba', () => {
    expect(html(low)).not.toContain('Con stock')
    expect(html(low)).not.toContain('12 u.</span>')
    const normal = html(product)
    expect(normal).toContain(_ === 'tabla' ? 'sin stock' : '12 u.')
    expect(normal).not.toContain('<li')
  })

  it('un producto sin nada en stock sigue mostrando que está agotado', () => {
    expect(html({ ...low, totalStock: 0, stockStatus: 'out' })).toMatch(/Sin stock|Agotado/)
  })
})

describe('mapa de productos', () => {
  it('conserva shortageVariants', async () => {
    const item = {
      id: 7, name: 'Remera', active: true, categoryId: 1, categoryName: 'Remeras', variantCount: 1, totalStock: 0, stockStatus: 'out',
      outOfStockCount: 1, minPrice: '100.00', maxPrice: '100.00', attributes: [], variants: [],
      shortageVariants: [{ variantId: 1, label: 'S', stock: 0 }],
    }
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ...body, items: [item] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
    const page = await getProducts({ q: '', categoryId: null, stock: 'low' })
    expect(page.items[0].shortageVariants).toEqual(item.shortageVariants)
  })
})
