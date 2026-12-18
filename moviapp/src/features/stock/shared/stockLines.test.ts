import { describe, expect, it } from 'vitest'
import type { StockLine } from '../../../types/stock'
import { applyAvailable } from './stockLines'

const line = (variantId: number | string, stock: number, quantity: number): StockLine => ({
  variantId, productName: 'Remera', label: 'M', code: `c${variantId}`, stock, quantity,
})

describe('applyAvailable (409 INSUFFICIENT_STOCK del egreso)', () => {
  const lines = [line(1, 10, 4), line(2, 5, 9), line('3', 8, 2)]

  it('corrige solo el disponible de las filas en conflicto y no toca cantidades ni borra filas', () => {
    const next = applyAvailable(lines, [{ variantId: 2, name: 'Remera · M', available: 3, requested: 9 }])
    expect(next).toHaveLength(3)
    expect(next.map((l) => l.quantity)).toEqual([4, 9, 2])
    expect(next.map((l) => l.stock)).toEqual([10, 3, 8])
  })

  it('compara ids como texto o número y soporta varios conflictos', () => {
    const next = applyAvailable(lines, [
      { variantId: '1', name: 'a', available: 0, requested: 4 },
      { variantId: 3, name: 'b', available: 1, requested: 2 },
    ])
    expect(next.map((l) => l.stock)).toEqual([0, 5, 1])
  })

  it('sin conflictos devuelve las mismas filas', () => {
    expect(applyAvailable(lines, [])).toEqual(lines)
  })
})
