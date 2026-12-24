import { describe, expect, it } from 'vitest'
import type { HistoryMovement } from '../../types/movements'
import { formatMoney } from '../../utils/format'
import { readFilters, typeChips } from './filters'
import { getRowStatus } from './rowStatus'

describe('Compras sin pagar', () => {
  it('es solo del admin, también por la URL', () => {
    const url = new URLSearchParams('tipo=purchase_unpaid')
    expect(readFilters(url, true).type).toBe('purchase_unpaid')
    expect(readFilters(url, false).type).toBe('all')
    expect(typeChips(false).map((c) => c.value)).not.toContain('purchase_unpaid')
    expect(typeChips(true).map((c) => c.value)).toContain('purchase_unpaid')
  })

  it('"Debe $ X" solo en una compra activa con deuda', () => {
    const buy = { type: 'stock_in', status: 'active', purchaseBalance: 600 } as HistoryMovement
    expect(getRowStatus(buy)).toEqual({ label: `Debe ${formatMoney(600)}`, tone: 'pending' })
    expect(getRowStatus({ ...buy, purchaseBalance: 0 }).label).toBe('Activo')
    expect(getRowStatus({ ...buy, purchaseBalance: null }).label).toBe('Activo')
    expect(getRowStatus({ ...buy, status: 'voided' }).label).toBe('Anulado')
  })
})
