import { describe, expect, it } from 'vitest'
import type { VariantResult } from '../../../types/stock'
import { formatMoney } from '../../../utils/format'
import {
  addInLine,
  buildStockInPayload,
  costError,
  fillCurrent,
  finalCost,
  isInEmpty,
  lineCost,
  parseInDraft,
  patchInLine,
  toInLine,
  withSuggested,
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

describe('compra con adicionales', () => {
  const envio = { id: 'e1', concept: 'Envío', amount: '22000' }
  const vacio = { id: 'e2', concept: '', amount: '' }

  it('precarga el costo de compra, no el final; sin purchaseCost usa cost', () => {
    expect(toInLine({ ...variant(1, 17350), purchaseCost: 10000 }).newCost).toBe(formatMoney(10000))
    expect(toInLine(variant(1, 1000)).newCost).toBe(formatMoney(1000))
    const old = parseInDraft({ items: [oldLine] })!.items
    expect(fillCurrent(old, [{ ...variant(1, 17350), purchaseCost: 10000 }])[0].newCost).toBe(formatMoney(10000))
  })

  it('costo final y total de la fila; la mercadería sigue sin adicionales', () => {
    const line = { ...toInLine(variant(1, 10000)), quantity: 3 }
    expect(finalCost(line, 7350) * line.quantity).toBe(52050)
    expect(totalCost([line])).toBe(30000)
  })

  it('el payload lleva extraCosts solo si hay alguno cargado', () => {
    const lines = [toInLine(variant(1, 1000, 2000))]
    expect(buildStockInPayload(lines, [vacio])).not.toHaveProperty('extraCosts')
    expect(buildStockInPayload(lines, [envio, vacio]).extraCosts).toEqual([{ concept: 'Envío', amount: 22000 }])
    expect(buildStockInPayload(lines, [envio]).items[0].unitCost).toBe(1000)
  })

  it('el borrador conserva los adicionales; uno viejo arranca sin ninguno; uno inválido vuelve al paso 1', () => {
    const items = [toInLine(variant(1, 1000, 2000))]
    expect(parseInDraft({ items, extras: [envio], step: 2 })).toMatchObject({ extras: [envio], step: 2 })
    expect(parseInDraft({ items, step: 2 })).toMatchObject({ extras: [], step: 2 })
    expect(parseInDraft({ items, extras: [{ ...envio, amount: '' }], step: 2 })?.step).toBe(1)
  })

  it('un borrador con solo un adicional cargado no está vacío; con una fila vacía sí', () => {
    expect(isInEmpty({ items: [], extras: [envio], supplier: '', goodsPay: { method: 'cash', amount: '' }, step: 1 })).toBe(false)
    expect(isInEmpty({ items: [], extras: [vacio], supplier: '', goodsPay: { method: 'cash', amount: '' }, step: 1 })).toBe(true)
  })
})

describe('proveedor y pagos', () => {
  const goodsPay = { method: 'transfer' as const, amount: '600' }
  const envio = { id: 'e1', concept: 'Envío', amount: '500', pay: { method: 'cash' as const, amount: '500' } }
  const caja = { id: 'e2', concept: 'Caja', amount: '100' }
  const lines = [toInLine(variant(1, 1000, 2000))]

  it('el pedido lleva proveedor y pagos solo si están cargados', () => {
    const payload = buildStockInPayload(lines, [envio, caja], { supplier: '  Textil Sur ', goodsPay })
    expect(payload.supplierName).toBe('Textil Sur')
    expect(payload.payment).toEqual({ method: 'transfer', amount: 600 })
    expect(payload.extraCosts).toEqual([
      { concept: 'Envío', amount: 500, payment: { method: 'cash', amount: 500 } },
      { concept: 'Caja', amount: 100 },
    ])
    const empty = buildStockInPayload(lines, [], { supplier: ' ', goodsPay: { method: 'cash', amount: '' } })
    expect(empty).not.toHaveProperty('supplierName')
    expect(empty).not.toHaveProperty('payment')
  })

  it('con mercadería en $0 no manda el pago aunque haya un monto escrito', () => {
    const free = [toInLine(variant(1, 0, 2000))]
    expect(buildStockInPayload(free, [], { supplier: '', goodsPay })).not.toHaveProperty('payment')
  })

  it('el borrador conserva proveedor y pagos; uno viejo arranca sin ellos y con sus líneas', () => {
    const draft = { items: lines, extras: [envio], supplier: 'Textil Sur', goodsPay, step: 2 }
    expect(parseInDraft(JSON.parse(JSON.stringify(draft)))).toMatchObject({ supplier: 'Textil Sur', goodsPay, extras: [envio], step: 2 })
    expect(parseInDraft({ items: [oldLine] })).toMatchObject({ supplier: '', goodsPay: { method: 'cash', amount: '' }, items: [{ quantity: 2 }] })
    expect(isInEmpty({ items: [], extras: [], supplier: 'X', goodsPay, step: 1 })).toBe(false)
  })
})

describe('precio sugerido en el ingreso', () => {
  const lines = () => addInLine([], variant(1, 1000, 2000))
  const price = (l: ReturnType<typeof lines>, markup: number, perUnit = 0) => withSuggested(l, perUnit, markup)[0].newPrice

  it('sin cambio de costo o sin porcentaje queda el precio actual', () => {
    expect(price(lines(), 100)).toBe(formatMoney(2000))
    expect(price(patchInLine(lines(), 1, { newCost: '1500' }), 0)).toBe(formatMoney(2000))
  })
  it('con cambio de costo propone el sugerido y se manda', () => {
    const changed = patchInLine(lines(), 1, { newCost: '1500' })
    expect(price(changed, 100)).toBe(formatMoney(3000))
    expect(buildStockInPayload(withSuggested(changed, 0, 100)).items[0].price).toBe(3000)
  })
  it('respeta el precio elegido por el usuario, también desde el borrador', () => {
    const typed = patchInLine(patchInLine(lines(), 1, { newCost: '1500' }), 1, { newPrice: '2500' })
    expect(price(typed, 100)).toBe('2500')
    const restored = parseInDraft(JSON.parse(JSON.stringify({ items: typed, step: 2 })))
    expect(price(restored!.items, 100)).toBe('2500')
  })
})
