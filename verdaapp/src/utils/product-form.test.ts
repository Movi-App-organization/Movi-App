import { describe, expect, it } from 'vitest'
import { wizardReducer } from '../features/products/create/wizardReducer'
import { formatMoney } from './format'
import { buildCreatePayload, INITIAL_WIZARD, SINGLE_KEY, validateStep } from './product-form'

const state = (cost: string, price = '2000') => ({
  ...INITIAL_WIZARD,
  name: 'Remera',
  categoryId: '3',
  costs: { [SINGLE_KEY]: cost },
  prices: { [SINGLE_KEY]: price },
})

describe('alta: costo y precio, sin stock', () => {
  it('manda el costo y ninguna cantidad', () => {
    expect(buildCreatePayload(state('1.000')).variants).toEqual([{ values: {}, price: 2000, cost: 1000 }])
    expect(JSON.stringify(buildCreatePayload(state('1000')))).not.toMatch(/stock/i)
  })

  it('el costo falta, puede ser 0 y no admite centavos', () => {
    expect(validateStep(state(''), 4)).toEqual({ [`cost:${SINGLE_KEY}`]: 'Ingresá el costo.' })
    expect(validateStep(state('0'), 4)).toEqual({})
    expect(validateStep(state('10,50'), 4)).toEqual({ [`cost:${SINGLE_KEY}`]: 'Costo inválido.' })
  })

  it('"Aplicar a todas" aplica solo el campo completo', () => {
    const next = wizardReducer(state('1000'), { type: 'applyAll', cost: formatMoney(1500), price: '' })
    expect(next.costs[SINGLE_KEY]).toBe(formatMoney(1500))
    expect(next.prices[SINGLE_KEY]).toBe('2000')
  })
})
