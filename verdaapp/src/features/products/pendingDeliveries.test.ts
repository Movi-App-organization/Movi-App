import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api'
import { readPendingDeliveries } from '../../lib/apiErrors'
import { PendingSalesList } from './PendingSalesList'

const sales = [
  { saleId: 7, ref: 'V-0007', customerName: 'Juana Pérez' },
  { saleId: 9, ref: 'V-0009', customerName: 'Ana Gómez' },
]
const error = (code: string, details: unknown) => new ApiError(409, { code, message: 'x', details })

describe('entregas pendientes', () => {
  it('lee las ventas de PENDING_DELIVERY y descarta otros 409 o entradas mal formadas', () => {
    expect(readPendingDeliveries(error('PENDING_DELIVERY', [...sales, { ref: 'V-1' }]))).toEqual(sales)
    expect(readPendingDeliveries(error('STOCK_NOT_ZERO', sales))).toEqual([])
    expect(readPendingDeliveries(new Error('x'))).toEqual([])
  })
  it('lista cada venta con número, cliente y link, sin ofrecer anularla', () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(PendingSalesList, { sales })))
    expect(html).toContain('href="/movimientos/7"')
    expect(html).toContain('href="/movimientos/9"')
    expect(html).toContain('V-0007')
    expect(html).toContain('Ana Gómez')
    expect(html).not.toContain('<button')
  })
  it('en Editar producto los links abren en otra pestaña, para no perder lo cargado', () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(PendingSalesList, { sales, newTab: true })),
    )
    expect(html.match(/target="_blank"/g)).toHaveLength(2)
  })
  it('sin ventas no dibuja nada', () => {
    expect(renderToStaticMarkup(createElement(PendingSalesList, { sales: [] }))).toBe('')
  })
})
