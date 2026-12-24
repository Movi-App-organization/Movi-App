import { describe, expect, it } from 'vitest'
import type { VariantResult } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import {
  addInLine,
  buildStockInPayload,
  costError,
  fillCurrent,
  lineCost,
  parseInDraft,
  patchInLine,
  toInLine,
  totalCost,
} from './stockIn'

const variant = (id: number, cost?: number, price?: number): VariantResult => ({
  variantId: id,
  productName: 'Remera',
  label: 'M',
  code: `C${id}`,
  stock: 3,
  ...(cost !== undefined ? { cost } : {}),
  ...(price !== undefined ? { price } : {}),
})
/** Una línea de un borrador de antes de los costos. */
const oldLine = { variantId: 1, productName: 'Remera', label: 'M', code: 'C1', stock: 3, quantity: 2 }

describe('líneas del ingreso', () => {
  it('arranca con el costo y el precio actuales; repetir suma una unidad sin pisar lo escrito', () => {
    let lines = addInLine([], variant(1, 1000, 2000))
    expect(lines[0]).toMatchObject({ quantity: 1, newCost: formatMoney(1000), newPrice: formatMoney(2000) })
    lines = addInLine(patchInLine(lines, 1, { newCost: '1200' }), variant(1, 1000, 2000))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ quantity: 2, newCost: '1200' })
  })

  it('costo vacío o inválido es error; 0 vale', () => {
    const line = toInLine(variant(1, 1000, 2000))
    expect(costError({ ...line, newCost: ' ' })).toBe('Ingresá el costo.')
    expect(costError({ ...line, newCost: '12,5' })).toBe('Costo inválido: va en pesos enteros.')
    expect(costError({ ...line, newCost: '0' })).toBeUndefined()
  })

  it('subtotal y total', () => {
    const lines = [
      { ...toInLine(variant(1, 1000, 2000)), quantity: 3 },
      { ...toInLine(variant(2, 500, 900)), quantity: 2 },
    ]
    expect(lineCost(lines[0])).toBe(3000)
    expect(totalCost(lines)).toBe(4000)
  })

  it('el payload manda el costo siempre y el precio solo si cambió', () => {
    const lines = [toInLine(variant(1, 1000, 2000)), { ...toInLine(variant(2, 500, 900)), newPrice: '1.100' }]
    expect(buildStockInPayload(lines).items).toEqual([
      { variantId: 1, quantity: 1, unitCost: 1000 },
      { variantId: 2, quantity: 1, unitCost: 500, price: 1100 },
    ])
  })
})

describe('borrador', () => {
  it('uno nuevo conserva lo escrito y el paso', () => {
    const items = [{ ...toInLine(variant(1, 1000, 2000)), newCost: '1200' }]
    expect(parseInDraft(JSON.parse(JSON.stringify({ items, step: 2 })))).toMatchObject({ step: 2, items: [{ newCost: '1200', cost: 1000 }] })
  })

  it('con un costo vacío vuelve al paso 1', () => {
    expect(parseInDraft({ items: [oldLine], step: 2 })?.step).toBe(1)
  })

  it('uno de antes de los costos conserva sus líneas', () => {
    expect(parseInDraft({ items: [oldLine] })).toMatchObject({ step: 1, items: [{ quantity: 2, newCost: '', newPrice: '' }] })
    expect(parseInDraft({ items: 'x' })).toBeNull()
  })

  it('fillCurrent completa lo que falta sin pisar lo escrito', () => {
    const lines = parseInDraft({ items: [oldLine] })!.items
    const [filled] = fillCurrent(patchInLine(lines, 1, { newCost: '1300' }), [variant(1, 1000, 2000)])
    expect(filled).toMatchObject({ cost: 1000, price: 2000, newCost: '1300', newPrice: formatMoney(2000) })
  })
})
