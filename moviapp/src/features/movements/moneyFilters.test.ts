import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { mapMovementsPage } from '../../services/movements-mappers'
import type { RawMovementRow } from '../../services/movements-mappers'
import { buildMovementsQuery } from '../../services/movements-service'
import { resolveRange } from '../../utils/dateRange'
import { applyFilterChange, countActive, readFilters, writeFilters } from './filters'
import { PeriodSummary } from './PeriodSummary'
import { PeriodAmount } from './PeriodAmount'

const read = (qs: string, isAdmin = true) => readFilters(new URLSearchParams(qs), isAdmin)
const query = (qs: string) => {
  const f = read(qs)
  const { from, to } = resolveRange(f, new Date('2026-12-29T15:00:00Z'))
  return Object.fromEntries(
    buildMovementsQuery({ q: f.q, type: f.type, from, to, userId: f.userId, productId: f.productId, money: f.money, excludeExchange: f.excludeExchange, page: 1 }),
  )
}
const DATES = 'fecha=custom&desde=2026-12-23&hasta=2026-12-29'

describe('filtros de dinero desde la URL', () => {
  it('collected y purchasePaid: se mandan sin status=all', () => {
    expect(query(`${DATES}&collected=1`)).toEqual({ page: '1', limit: '30', from: '2026-12-23', to: '2026-12-29', collected: '1' })
    expect(query(`${DATES}&purchasePaid=1`)).toEqual({ page: '1', limit: '30', from: '2026-12-23', to: '2026-12-29', purchasePaid: '1' })
  })

  it('excludeExchange: con tipo venta y sin status=all', () => {
    expect(query(`tipo=sale&${DATES}&excludeExchange=1`)).toEqual({
      page: '1', limit: '30', type: 'sale', from: '2026-12-23', to: '2026-12-29', excludeExchange: '1',
    })
  })

  it('collected y purchasePaid no se combinan: vale collected', () => {
    expect(read('collected=1&purchasePaid=1').money).toBe('collected')
  })

  it('el vendedor no puede usar collected ni purchasePaid, pero sí excludeExchange', () => {
    expect(read('collected=1', false).money).toBeUndefined()
    expect(read('purchasePaid=1', false).money).toBeUndefined()
    expect(read('excludeExchange=1', false).excludeExchange).toBe(true)
  })

  it('sin las banderas, todo igual que antes', () => {
    expect(query('tipo=sale')).toMatchObject({ status: 'all', type: 'sale' })
  })

  it('el enlace de pendientes no aplica los 7 días por defecto', () => {
    expect(query('tipo=pending&fecha=custom')).toEqual({ page: '1', limit: '30', type: 'pending' })
    expect(query('tipo=purchase_unpaid&fecha=custom')).toEqual({ page: '1', limit: '30', type: 'purchase_unpaid' })
  })

  it('se conservan al escribir la URL y cuentan como filtros activos', () => {
    const f = read(`${DATES}&collected=1`)
    expect(writeFilters(new URLSearchParams(), f).get('collected')).toBe('1')
    expect(countActive(f)).toBe(2)
  })

  it('elegir un tipo las quita; cambiar la fecha no', () => {
    const f = read(`${DATES}&collected=1`)
    expect(applyFilterChange(f, { type: 'sale' }).money).toBeUndefined()
    expect(applyFilterChange(f, { from: '2026-12-01' }).money).toBe('collected')
  })
})

const row = {
  id: 1, ref: 'D-0001', type: 'return', status: 'active', detail: 'Buzo', amount: '-100.00', units: 1, userName: 'Ana',
  createdAt: '2026-12-01T16:00:00.000Z', customerName: null, paymentStatus: null, deliveryStatus: null, balance: null, periodAmount: '-100.00',
} satisfies RawMovementRow

describe('periodAmount y periodTotal', () => {
  it('se pasan a pesos con signo', () => {
    const page = mapMovementsPage({ items: [row], page: 1, limit: 30, total: 1, periodTotal: '-100.00' })
    expect(page.items[0].periodAmount).toBe(-100)
    expect(page.periodTotal).toBe(-100)
  })

  it('sin las banderas no aparecen', () => {
    const page = mapMovementsPage({ items: [{ ...row, periodAmount: undefined }], page: 1, limit: 30, total: 1 })
    expect(page.items[0]).not.toHaveProperty('periodAmount')
    expect(page).not.toHaveProperty('periodTotal')
  })

  it('el reintegro va con signo y en rojo', () => {
    const markup = renderToStaticMarkup(createElement(PeriodAmount, { value: -100 }))
    expect(markup).toContain('−$ 100')
    expect(markup).toContain('text-danger-700')
    expect(renderToStaticMarkup(createElement(PeriodAmount, { value: 100 }))).not.toContain('text-danger-700')
  })

  it('resumen con el total y la aclaración de la fecha', () => {
    const markup = renderToStaticMarkup(createElement(PeriodSummary, { money: 'collected', total: 1500 }))
    expect(markup).toContain('Total del período: $ 1.500')
    expect(markup).toContain('La fecha de cada fila es la del movimiento')
  })
})
