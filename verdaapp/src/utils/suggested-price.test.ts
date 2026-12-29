import { describe, expect, it } from 'vitest'
import { gainPct, suggestedPrice } from './suggested-price'

describe('suggestedPrice', () => {
  it('con porcentaje 0 no hay sugerido', () => expect(suggestedPrice(11500, 0)).toBeNull())
  it('$11.500 al 100% da $23.000', () => expect(suggestedPrice(11500, 100)).toBe(23000))
  it('el empate entre dos múltiplos de $50 sube', () => {
    expect(suggestedPrice(100, 25)).toBe(150) // 125
    expect(suggestedPrice(1100, 25)).toBe(1400) // 1375
  })
  it('redondea al más cercano cuando no divide exacto', () => {
    expect(suggestedPrice(999, 33)).toBe(1350) // 1328,67
    expect(suggestedPrice(1001, 10)).toBe(1100) // 1101,1
  })
  it('si redondea a $0 no sugiere', () => expect(suggestedPrice(10, 50)).toBeNull())
})

describe('gainPct', () => {
  it('sobre el costo; sin costo no calcula', () => {
    expect([gainPct(200, 100), gainPct(80, 100), gainPct(80, 0)]).toEqual([100, -20, null])
  })
})
