import { describe, expect, it } from 'vitest'
import { notRevertedText } from './not-reverted'

const item = (field: string, id = 1) => ({ entity: 'variant', id, field })

describe('notRevertedText', () => {
  it('sin pendientes no hay aviso', () => expect(notRevertedText([])).toBeNull())
  it('costo, precio o los dos', () => {
    expect(notRevertedText([item('cost')])).toBe('El costo no cambió: hay un movimiento más nuevo.')
    expect(notRevertedText([item('price')])).toBe('El precio no cambió: hay un movimiento más nuevo.')
    expect(notRevertedText([item('cost'), item('price')])).toBe('El costo y el precio no cambiaron: hay un movimiento más nuevo.')
  })
  it('varias variantes', () => {
    expect(notRevertedText([item('price', 1), item('price', 2)])).toBe('El precio no cambió en 2 variantes: hay movimientos más nuevos.')
  })
})
