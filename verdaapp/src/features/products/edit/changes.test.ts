import { describe, expect, it } from 'vitest'
import type { ProductDetail } from '../../../types/products'
import { buildUpdatePayload, diffChanges, initialValues, openBase, rebase, summarizeChanges } from './changes'
import type { EditFormValues } from './editSchema'
import { formatMoney } from '../../../utils/format'

const product = (stocks: [number, number] = [8, 12]): ProductDetail => ({
  id: 1448,
  name: 'Remera',
  active: true, creationVoided: false,
  category: 'Remeras',
  categoryId: 3,
  createdAt: '2026-12-01T12:00:00.000Z',
  totalStock: stocks[0] + stocks[1],
  variantCount: 2,
  price: 100,
  maxPrice: 100,
  soldThisMonth: 0,
  attributes: [{ name: 'Talle', values: ['S', 'M'] }],
  variants: [
    { id: 10, code: '00144801', values: { Talle: 'S' }, price: 100, cost: 60, stock: stocks[0] },
    { id: 11, code: '00144802', values: { Talle: 'M' }, price: 100, cost: 60, stock: stocks[1] },
  ],
  inactiveVariants: [],
  history: [
    { id: 90, ref: 'P-0090', type: 'product_edit', status: 'active', detail: '', userId: 7, userName: 'Ana', reason: 'x', units: 0, createdAt: '2026-12-02T12:00:00.000Z' },
    { id: 80, ref: 'P-0080', type: 'product_create', status: 'active', detail: '', userId: 7, userName: 'Ana', reason: null, units: 20, createdAt: '2026-12-01T12:00:00.000Z' },
  ],
})

const typed = (base: ReturnType<typeof openBase>, patch: Partial<EditFormValues> & { stocks?: string[]; prices?: string[]; costs?: string[] }): EditFormValues => {
  const v = initialValues(base)
  return {
    ...v,
    ...patch,
    variants: v.variants.map((x, i) => ({ ...x, stock: patch.stocks?.[i] ?? x.stock, price: patch.prices?.[i] ?? x.price, cost: patch.costs?.[i] ?? x.cost })),
    reason: patch.reason ?? 'Conteo físico',
  }
}

describe('buildUpdatePayload', () => {
  it('manda la diferencia de stock contra el valor al abrir, no el valor final', () => {
    const base = openBase(product([8, 12]))
    const payload = buildUpdatePayload(base.product, typed(base, { stocks: ['5', '12'] }))
    expect(payload.variants).toEqual([{ id: 10, stockAdjustment: -3 }])
  })

  it('un refresco de fondo del producto NO cambia la diferencia ni lo que se escribió', () => {
    // El usuario abre el formulario con stock 8 y escribe 5.
    const base = openBase(product([8, 12]))
    const values = typed(base, { stocks: ['5', '12'] })
    // Mientras tanto, otra persona ingresa 10 unidades: el producto "vivo" ahora tiene 18.
    const refreshed = product([18, 12])
    expect(refreshed.variants[0].stock).toBe(18)
    // La diferencia sigue siendo contra el valor al abrir (8), no contra el refrescado (18).
    expect(buildUpdatePayload(base.product, values).variants).toEqual([{ id: 10, stockAdjustment: -3 }])
    expect(diffChanges(base.product, values).variants[0].stockChanged).toBe(true)
    // El formulario no se vuelve a armar con el producto refrescado: los valores iniciales son los de la foto.
    expect(initialValues(base).variants[0].stock).toBe('8')
    expect(initialValues(openBase(refreshed)).variants[0].stock).toBe('18')
  })

  it('manda solo lo que cambió', () => {
    const base = openBase(product())
    expect(buildUpdatePayload(base.product, typed(base, {}))).toEqual({ reason: 'Conteo físico', variants: [] })
    const payload = buildUpdatePayload(base.product, typed(base, { name: '  Remera premium ', prices: ['150', '100'] }))
    expect(payload).toEqual({ reason: 'Conteo físico', name: 'Remera premium', variants: [{ id: 10, price: 150 }] })
    expect(payload.categoryId).toBeUndefined()
  })

  it('cambia la categoría por id, precio y stock juntos, y recorta el motivo', () => {
    const base = openBase(product())
    const payload = buildUpdatePayload(base.product, typed(base, { categoryId: '4', prices: ['100', '1.250'], stocks: ['8', '20'], reason: '  Ajuste  ' }))
    expect(payload).toEqual({
      reason: 'Ajuste',
      categoryId: '4',
      variants: [{ id: 11, price: 1250, stockAdjustment: 8 }],
    })
  })
})

describe('costo', () => {
  it('cambiar solo el costo manda solo el costo, y lo resume', () => {
    const base = openBase(product())
    const values = typed(base, { costs: ['75', '75'] })
    expect(buildUpdatePayload(base.product, values).variants).toEqual([{ id: 10, cost: 75 }, { id: 11, cost: 75 }])
    const changes = diffChanges(base.product, values)
    expect(changes.count).toBe(2)
    expect(changes.variants.map((v) => [v.costChanged, v.priceChanged])).toEqual([[true, false], [true, false]])
    expect(summarizeChanges(base.product, changes, values)).toEqual([`2 costos modificados: ${formatMoney(60)} → ${formatMoney(75)}`])
  })
})

describe('openBase y rebase', () => {
  it('recuerda el último movimiento conocido', () => {
    expect(openBase(product()).lastHistoryId).toBe(90)
    expect(openBase({ ...product(), history: [] }).lastHistoryId).toBeNull()
  })

  it('después de guardar, el punto de partida es lo que dejó la API', () => {
    const base = openBase(product([8, 12]))
    const next = rebase(base, {
      movementId: 91,
      movementRef: 'P-0091',
      product: {
        name: 'Remera premium', category: 'Buzos', categoryId: 4, totalStock: 17, attributes: base.product.attributes, inactiveVariants: [],
        variants: [{ ...base.product.variants[0], price: 150, cost: 70, stock: 5 }, base.product.variants[1]],
      },
    })
    expect(next.product.name).toBe('Remera premium')
    expect(next.product.categoryId).toBe(4)
    expect(next.product.variants.map((v) => [v.cost, v.price, v.stock])).toEqual([[70, 150, 5], [60, 100, 12]])
    expect(next.lastHistoryId).toBe(91)
    // Sin cambios nuevos, no hay nada para mandar.
    expect(buildUpdatePayload(next.product, typed(next, {})).variants).toEqual([])
    expect(diffChanges(next.product, initialValues(next)).count).toBe(0)
  })
})
