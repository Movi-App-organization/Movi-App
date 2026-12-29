import { describe, expect, it } from 'vitest'
// La cuenta real de la API, no una copia: si cambia allá, este test lo detecta.
// @ts-expect-error la API es JavaScript, sin tipos
import { purchaseTotals } from '../../../../../api/src/utils/purchase-costs.js'
import { formatMoney } from '../../../utils/format'
import { extraPerUnit } from './extras'
import { finalCost, toInLine } from './stockIn'

const line = (id: number, quantity: number, cost: number) => ({
  ...toInLine({ variantId: id, productName: 'Remera', label: 'M', code: `C${id}`, stock: 0 }),
  quantity,
  newCost: formatMoney(cost),
})

const CASES: { name: string; items: [quantity: number, cost: number][]; extras: number[] }[] = [
  { name: 'sin adicionales', items: [[3, 1000]], extras: [] },
  { name: 'división exacta', items: [[10, 5000]], extras: [1000] },
  { name: 'empate justo en $25', items: [[4, 900]], extras: [100] },
  { name: 'un peso debajo del empate', items: [[4, 900]], extras: [99] },
  { name: 'no divide exacto, varios ítems y adicionales', items: [[10, 10000], [12, 6500], [8, 4500]], extras: [35000, 10000] },
  { name: 'adicional chico entre muchas unidades', items: [[999, 1], [1, 999999]], extras: [7] },
]

describe('costo final: el front y la API dan lo mismo', () => {
  it.each(CASES)('$name', ({ items, extras }) => {
    const lines = items.map(([quantity, cost], i) => line(i + 1, quantity, cost))
    const units = lines.reduce((sum, l) => sum + l.quantity, 0)
    const perUnit = extraPerUnit(extras.map((amount, i) => ({ id: `${i}`, concept: 'x', amount: String(amount) })), units)
    const api = purchaseTotals(
      items.map(([quantity, cost]) => ({ quantity, unitPrice: String(cost) })),
      extras.map((amount) => ({ concept: 'x', amount: String(amount) })),
    )
    expect(lines.map((l) => finalCost(l, perUnit))).toEqual(api.finalCosts.map(Number))
  })
})
