// El motivo se ve en el detalle del alta y de la compra, y solo si hay.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { mapMovementDetail } from '../../../services/movements-mappers'
import type { RawMovementDetail } from '../../../services/movements-mappers'
import { ProductCreateContent } from './ProductContent'
import { StockInContent } from './StockContent'

const base = { id: 7, ref: 'X-0007', status: 'active', createdAt: '2026-12-28T12:00:00.000Z', user: { id: 1, name: 'Ana', role: 'admin' }, events: [] }
const html = (type: 'stock_in' | 'product_create', reason: string | null) => {
  const detail = mapMovementDetail({ ...base, type, reason, product: { id: 1, name: 'Gorra' }, lines: [], variants: [] } as unknown as RawMovementDetail)
  const content =
    detail.type === 'stock_in' ? createElement(StockInContent, { detail }) : detail.type === 'product_create' ? createElement(ProductCreateContent, { detail }) : null
  return renderToStaticMarkup(createElement(MemoryRouter, null, content))
}

describe.each(['stock_in', 'product_create'] as const)('motivo en el detalle (%s)', (type) => {
  it('se muestra', () => {
    const markup = html(type, 'Importación CSV')
    expect(markup).toContain('Motivo')
    expect(markup).toContain('Importación CSV')
  })

  it('sin motivo no aparece la fila', () => {
    expect(html(type, null)).not.toContain('Motivo')
  })
})
