import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api'
import { readInactiveBlock, readStockNotZero } from '../../lib/apiErrors'
import { productBlockMessage, stockNotZeroMessage } from './deactivation'
import { InactiveProductLinks } from './InactiveProductLinks'

const error = (status: number, code: string, message: string, details: unknown) => new ApiError(status, { code, message, details })

describe('aviso de algo dado de baja', () => {
  it('variante: suma el nombre al mensaje de la API y enlaza el producto una sola vez', () => {
    const details = [
      { variantId: 1, productId: 5, name: 'Remera · S' },
      { variantId: 2, productId: 5, name: 'Remera · M' },
    ]
    expect(readInactiveBlock(error(409, 'VARIANT_INACTIVE', 'La variante está dada de baja.', details))).toEqual({
      message: 'La variante está dada de baja. Remera · S, Remera · M.',
      products: [{ productId: 5, name: 'Remera · S' }],
    })
  })
  it('producto: el mensaje de la API y sus productos', () => {
    const block = readInactiveBlock(error(409, 'PRODUCT_INACTIVE', 'Está dado de baja.', [{ productId: 5, name: 'Remera' }]))
    expect(block).toEqual({ message: 'Está dado de baja.', products: [{ productId: 5, name: 'Remera' }] })
  })
  it('ignora el 422 de la venta y cualquier otro error', () => {
    expect(readInactiveBlock(error(422, 'VARIANT_INACTIVE', 'x', { variantIds: [1] }))).toBeNull()
    expect(readInactiveBlock(new Error('x'))).toBeNull()
  })
  it('en la devolución el link abre en otra pestaña, para no perder lo cargado', () => {
    const links = createElement(InactiveProductLinks, { products: [{ productId: 5, name: 'Remera' }], newTab: true })
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, links))
    expect(html).toContain('target="_blank"')
    expect(html).toContain('href="/productos/5"')
  })
})

describe('aviso de stock con variantes dadas de baja', () => {
  const inactiveVariants = [{ variantId: 9, name: 'Remera · S', stock: 6 }]
  const expected =
    'Para dar de baja el producto, el stock tiene que estar en 0. Hoy tiene 6 unidades. La variante dada de baja Remera · S tiene 6: reactivala desde Editar producto.'

  it('nombra la variante, desde la pantalla y desde la respuesta de la API', () => {
    expect(productBlockMessage(6, inactiveVariants)).toBe(expected)
    const err = error(409, 'STOCK_NOT_ZERO', 'x', [{ productId: 5, variantId: null, name: 'Remera', stock: 6, inactiveVariants }])
    expect(stockNotZeroMessage(readStockNotZero(err))).toBe(expected)
  })
})
