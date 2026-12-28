import { describe, expect, it } from 'vitest'
import type { ProductDetail } from '../../../types/products'
import { additionProblem, buildUpdatePayload, diffChanges, initialValues, openBase, rebase, summarizeChanges } from './changes'
import type { EditFormValues } from './editSchema'

const product: ProductDetail = {
  id: 5, name: 'Remera', active: true, creationVoided: false, category: 'Remeras', categoryId: 3, createdAt: '2026-12-01T12:00:00.000Z',
  totalStock: 4, variantCount: 2, price: 100, maxPrice: 100, soldThisMonth: 0,
  attributes: [{ name: 'Talle', values: ['S', 'M'] }, { name: 'Color', values: ['Rojo'] }],
  variants: [
    { id: 10, code: 'a', values: { Talle: 'S', Color: 'Rojo' }, price: 100, cost: 60, stock: 4 },
    { id: 11, code: 'b', values: { Talle: 'M', Color: 'Rojo' }, price: 100, cost: 60, stock: 0 },
  ],
  inactiveVariants: [{ id: 12, code: 'c', values: { Talle: 'L', Color: 'Rojo' }, price: 80, cost: 50, stock: 0 }],
  history: [],
}

const form = (patch: (v: EditFormValues) => void): EditFormValues => {
  const v = initialValues(openBase(product))
  v.reason = 'Cambios'
  patch(v)
  return v
}

describe('combinación repetida', () => {
  const added = (...values: string[]) => ({ values, cost: '1', price: '1' })
  const problem = (rows: ReturnType<typeof added>[], i = 0) => additionProblem(product, rows, i, [])

  it('rechaza una activa, sin distinguir mayúsculas ni tildes', () => {
    expect(problem([added('s', 'rójo')])).toEqual({ kind: 'exists' })
  })
  it('una dada de baja ofrece reactivar', () => {
    expect(problem([added('l', 'ROJO')])).toEqual({ kind: 'inactive', variant: product.inactiveVariants[0] })
  })
  it('rechaza dos nuevas iguales, y permite una distinta o incompleta', () => {
    expect(problem([added('XL', 'Rojo'), added('xl', 'rojo')], 1)).toEqual({ kind: 'repeated' })
    expect(problem([added('XL', 'Rojo')])).toBeNull()
    expect(problem([added('S', '')])).toBeNull()
  })
  it('una ya marcada para reactivar cuenta como existente', () => {
    expect(additionProblem(product, [added('L', 'Rojo')], 0, ['12'])).toEqual({ kind: 'exists' })
  })
})

describe('alta, baja y reactivación en el formulario', () => {
  const values = form((v) => {
    v.variants[1].remove = true
    v.reactivated = ['12']
    v.added = [{ values: ['XL', ' Azul '], cost: '70', price: '1.200' }]
  })

  it('arma el pedido', () => {
    expect(buildUpdatePayload(product, values)).toEqual({
      reason: 'Cambios',
      variants: [{ id: 11, active: false }, { id: 12, active: true }],
      add: [{ values: { Talle: 'XL', Color: 'Azul' }, cost: 70, price: 1200 }],
    })
  })
  it('cuenta y resume los cambios', () => {
    const c = diffChanges(product, values)
    expect(c.count).toBe(3)
    expect(summarizeChanges(product, c, values)).toEqual(['1 variante nueva', '1 variante dada de baja', '1 variante reactivada'])
  })
})

describe('estado después de guardar', () => {
  it('queda con las variantes nuevas y sin las dadas de baja', () => {
    const next = rebase(openBase(product), {
      movementId: 91,
      product: {
        name: 'Remera', category: 'Remeras', categoryId: 3, totalStock: 4,
        attributes: [{ name: 'Talle', values: ['S', 'XL'] }, { name: 'Color', values: ['Rojo'] }],
        variants: [product.variants[0], { id: 13, code: 'd', values: { Talle: 'XL', Color: 'Rojo' }, price: 200, cost: 90, stock: 0 }],
        inactiveVariants: [product.variants[1], ...product.inactiveVariants],
      },
    })
    expect(next.product.variants.map((v) => v.id)).toEqual([10, 13])
    expect(next.product.inactiveVariants.map((v) => v.id)).toEqual([11, 12])
    expect(next.product.attributes[0].values).toEqual(['S', 'XL'])
    const fresh = initialValues(next)
    expect(fresh.added).toEqual([])
    expect(fresh.reactivated).toEqual([])
    expect(diffChanges(next.product, fresh).count).toBe(0)
  })
})
