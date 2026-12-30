import { describe, expect, it } from 'vitest'
import { dashboardLinks } from './links'

const links = dashboardLinks({ from: '2026-12-23', to: '2026-12-29' })

describe('enlaces de cada bloque del Inicio', () => {
  it('ventas totales: ventas del período sin las de cambio', () => {
    expect(links.sales).toBe('/movimientos?tipo=sale&fecha=custom&desde=2026-12-23&hasta=2026-12-29&excludeExchange=1')
  })
  it('ventas pendientes: sin fechas (no aplica los 7 días)', () => {
    expect(links.pending).toBe('/movimientos?tipo=pending&fecha=custom')
  })
  it('ingresos cobrados', () => {
    expect(links.collected).toBe('/movimientos?fecha=custom&desde=2026-12-23&hasta=2026-12-29&collected=1')
  })
  it('costos pagados', () => {
    expect(links.costsPaid).toBe('/movimientos?fecha=custom&desde=2026-12-23&hasta=2026-12-29&purchasePaid=1')
  })
  it('costos no pagados: compras sin pagar, sin fechas', () => {
    expect(links.purchaseDebt).toBe('/movimientos?tipo=purchase_unpaid&fecha=custom')
  })
  it('costos totales: productos', () => {
    expect(links.stockValue).toBe('/productos')
  })
  it('falta stock', () => {
    expect(links.stockShortage).toBe('/productos?stock=low')
  })
})
