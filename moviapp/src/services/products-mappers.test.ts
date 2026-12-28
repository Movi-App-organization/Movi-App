import { describe, expect, it } from 'vitest'
import { MoneyFormatError } from '../utils/money'
import { describeHistory } from '../utils/product-history'
import { mapCreatedProduct, mapListItem, mapProductDetail, mapUpdatedProduct } from './products-mappers'
import type { RawProductDetail } from './products-mappers'

const rawVariant = (id: number, size: string, price: string, stock: number, active = true) => ({
  id,
  code: `0014480${id % 10}`,
  price,
  stock,
  active,
  values: [{ attributeName: 'Talle', value: size }],
})

const rawDetail = (): RawProductDetail => ({
  id: 1448,
  name: 'Remera',
  active: true,
  categoryId: 3,
  categoryName: 'Remeras',
  variantCount: 2,
  totalStock: 10,
  stockStatus: 'ok',
  outOfStockCount: 0,
  minPrice: '100.00',
  maxPrice: '150.00',
  attributes: [{ name: 'Talle', values: ['S', 'M'] }],
  variants: [rawVariant(1, 'S', '100.00', 4), rawVariant(2, 'M', '150.00', 6), rawVariant(3, 'L', '100.00', 0, false)],
  createdAt: '2026-12-01T12:00:00.000Z',
  soldThisMonth: 3,
  history: [
    {
      id: 91, ref: 'P-0091', type: 'product_edit', status: 'active', userId: 7, userName: 'Ana', reason: 'Conteo',
      createdAt: '2026-12-02T12:00:00.000Z', units: -3,
      changes: [
        { field: 'category', before: 'Remeras', after: 'Buzos' },
        { field: 'price', variantLabel: 'S', before: '100.00', after: '150.00' },
        { field: 'stock', variantLabel: 'S', before: 8, after: 5 },
      ],
    },
    { id: 80, ref: 'P-0080', type: 'product_create', status: 'active', userId: 7, userName: 'Ana', reason: null, createdAt: '2026-12-01T12:00:00.000Z', units: 20, changes: [] },
  ],
})

describe('mapListItem', () => {
  it('convierte montos a pesos, resume atributos y usa el id como código', () => {
    const item = mapListItem({ ...rawDetail(), minPrice: '100.00', maxPrice: '150.00' })
    expect(item).toEqual({
      id: 1448,
      name: 'Remera',
      category: 'Remeras',
      variantCount: 2,
      attributeSummary: ['Talle (2)'],
      price: 100,
      maxPrice: 150,
      totalStock: 10,
      stockStatus: 'ok',
      outOfStockCount: 0,
    })
  })
  it('un producto sin variantes activas no trae precios', () => {
    const item = mapListItem({ ...rawDetail(), minPrice: null, maxPrice: null, totalStock: 0, stockStatus: 'out' })
    expect(item.price).toBe(0)
    expect(item.stockStatus).toBe('out')
  })
  it('falla si la API manda centavos en vez de redondear', () => {
    expect(() => mapListItem({ ...rawDetail(), minPrice: '99.50' })).toThrow(MoneyFormatError)
  })
})

describe('mapProductDetail', () => {
  it('oculta las variantes inactivas y arma el mapa de valores', () => {
    const d = mapProductDetail(rawDetail())
    expect(d.variants.map((v) => v.id)).toEqual([1, 2])
    expect(d.variants[0]).toMatchObject({ code: '00144801', values: { Talle: 'S' }, price: 100, stock: 4 })
    expect(d.categoryId).toBe(3)
    expect(d.soldThisMonth).toBe(3)
    expect(d.active).toBe(true)
  })
  it('un producto dado de baja llega con active=false', () => {
    expect(mapProductDetail({ ...rawDetail(), active: false }).active).toBe(false)
  })
  it('el historial lleva usuario, motivo y un texto armado en el front', () => {
    const [edit, create] = mapProductDetail(rawDetail()).history
    expect(edit).toMatchObject({ id: 91, userId: 7, reason: 'Conteo', units: -3 })
    expect(edit.detail).toBe('Categoría: Remeras → Buzos · Precio S: $ 100 → $ 150 · Stock S: 8 → 5')
    expect(create.detail).toBe('Alta del producto · +20 u.')
  })
})

describe('mapCreatedProduct y mapUpdatedProduct', () => {
  it('toman el movimiento P- de la respuesta', () => {
    const raw = { ...rawDetail(), movement: { id: 92, ref: 'P-0092', createdAt: '2026-12-03T10:00:00.000Z' } }
    expect(mapCreatedProduct(raw)).toEqual({ id: 1448, movementRef: 'P-0092', createdAt: '2026-12-03T10:00:00.000Z' })
    const updated = mapUpdatedProduct(raw)
    expect(updated.movementId).toBe(92)
    expect(updated.product.variants.map((v) => [v.id, v.price, v.stock])).toEqual([[1, 100, 4], [2, 150, 6]])
    expect(updated.product.inactiveVariants.map((v) => v.id)).toEqual([3])
  })
})

describe('describeHistory', () => {
  it('ventas, ingresos y egresos muestran las unidades con signo', () => {
    expect(describeHistory({ type: 'sale', units: -2, changes: [] })).toBe('−2 u.')
    expect(describeHistory({ type: 'stock_in', units: 4, changes: [] })).toBe('+4 u.')
    expect(describeHistory({ type: 'return', units: 0, changes: [] })).toBe('0 u.')
  })
  it('una edición larga se recorta', () => {
    const changes = ['name', 'category', 'active', 'variantAdded'].map((field) => ({ field, before: 'a', after: 'b' }))
    expect(describeHistory({ type: 'product_edit', units: 0, changes })).toMatch(/· \+1 más$/)
    expect(describeHistory({ type: 'product_edit', units: 0, changes: [] })).toBe('Edición del producto')
  })
})
