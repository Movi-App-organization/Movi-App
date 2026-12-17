import { describe, expect, it } from 'vitest'
import { MoneyFormatError, parseApiMoney } from './money'
import { parsePrice } from './product-form'

describe('parseApiMoney', () => {
  it('convierte strings de la API a pesos enteros', () => {
    expect(parseApiMoney('100.00')).toBe(100)
    expect(parseApiMoney('0.00')).toBe(0)
    expect(parseApiMoney('1500')).toBe(1500)
    expect(parseApiMoney('2500.0')).toBe(2500)
    expect(parseApiMoney(300)).toBe(300)
  })
  it('falla ante centavos o basura, no redondea', () => {
    for (const v of ['99.50', '100.01', 'abc', '', '1,5', '12.345', '1e3', ' ']) {
      expect(() => parseApiMoney(v)).toThrow(MoneyFormatError)
    }
    expect(() => parseApiMoney(10.5)).toThrow(MoneyFormatError)
  })
})

describe('parsePrice', () => {
  it('acepta solo pesos enteros', () => {
    expect(parsePrice('29900')).toBe(29900)
    expect(parsePrice('$ 29.900')).toBe(29900)
    expect(parsePrice('1.234')).toBe(1234)
    expect(parsePrice('1.234.567')).toBe(1234567)
    expect(parsePrice('0')).toBe(0)
  })
  it('rechaza decimales, comas y vacío', () => {
    for (const v of ['12,5', '1.5', '1.234,50', '12.50', '', 'abc', '-5', '1.23']) {
      expect(parsePrice(v)).toBeNull()
    }
  })
})
