import { describe, expect, it } from 'vitest'
import type { StockInMovement } from '../../types/movement-detail'
import { formatMoney } from '../../utils/format'
import { voidEffectText } from './voidEffect'

describe('voidEffectText de una compra', () => {
  const buy = (paid: number | null) =>
    ({
      type: 'stock_in',
      lines: [{ name: 'Remera', code: 'C1', quantity: 2 }],
      purchase: paid === null ? null : { paid },
    }) as unknown as StockInMovement

  it('avisa que se anulan los pagos solo si hay alguno', () => {
    expect(voidEffectText(buy(400))).toContain(`También se anulan sus pagos (${formatMoney(400)}).`)
    expect(voidEffectText(buy(0))).not.toContain('pagos')
    expect(voidEffectText(buy(null))).not.toContain('pagos')
  })
})
