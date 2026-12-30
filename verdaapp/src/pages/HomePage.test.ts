import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PeriodSheet } from '../features/dashboard/PeriodSheet'
import { useDashboard, useUnpaidPurchases } from '../hooks/useDashboard'
import type { Dashboard } from '../types/dashboard'
import { HomePage } from './HomePage'

const auth = vi.hoisted(() => ({ role: 'admin' }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ session: { role: auth.role } }) }))
vi.mock('../hooks/useDashboard', () => ({ useDashboard: vi.fn(), useUnpaidPurchases: vi.fn() }))
vi.mock('../hooks/useBusinessSettings', () => ({ useBusinessSettings: () => ({ data: { lowStockThreshold: 3, suggestedMarkup: 0 } }) }))

const admin: Dashboard = {
  period: { salesTotal: 17, collected: 30000, costsPaid: 1000 },
  current: {
    pendingCount: 12,
    pendingSales: [{ id: 9, ref: 'V-0009', customerName: 'Juana', paymentStatus: 'partial', deliveryStatus: 'pending', balance: 600, createdAt: '2026-03-10T16:00:00.000Z' }],
    purchaseDebt: { total: 5000, count: 2 },
    stockValue: 90000,
    stockShortage: {
      total: 2,
      items: [
        { variantId: 3, productId: 7, productName: 'Remera', label: 'S', stock: 0 },
        { variantId: 4, productId: 7, productName: 'Remera', label: 'M', stock: 2 },
      ],
    },
  },
}
const seller: Dashboard = { period: { salesTotal: 4 }, current: { pendingCount: 0, pendingSales: [] } }
const empty: Dashboard = {
  period: { salesTotal: 0, collected: 0, costsPaid: 0 },
  current: { pendingCount: 0, pendingSales: [], purchaseDebt: { total: 0, count: 0 }, stockValue: 0, stockShortage: { total: 0, items: [] } },
}

type State = Partial<ReturnType<typeof useDashboard>>
const dashboard = (state: State) =>
  vi.mocked(useDashboard).mockReturnValue({ data: null, period: 'today', isLoading: false, isRefreshing: false, error: null, refetch: vi.fn(), ...state } as ReturnType<typeof useDashboard>)
const debts = (items: { id: number; ref: string; supplierName: string | null; total: number; balance: number; createdAt: string }[] | null) =>
  vi.mocked(useUnpaidPurchases).mockReturnValue({ items, isLoading: false, error: null, refetch: vi.fn() })

const render = (url = '/') =>
  renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [url] }, createElement(HomePage))).replaceAll('&amp;', '&')
const has = (markup: string, href: string) => markup.includes(`href="${href}"`)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-29T15:00:00Z'))
  auth.role = 'admin'
  debts([{ id: 4, ref: 'C-0004', supplierName: 'Telas SA', total: 800, balance: 300, createdAt: '2026-03-10T16:00:00.000Z' }])
})

const CARDS = ['Ventas totales', 'Ventas pendientes', 'Ingresos cobrados', 'Costos pagados', 'Costos no pagados', 'Costos totales', 'Falta stock']
const cardCount = (markup: string) => (markup.match(/data-card=/g) ?? []).length
const listCount = (markup: string) => (markup.match(/data-list=/g) ?? []).length

describe('Inicio · admin', () => {
  it('7 tarjetas, 3 listas, selector y enlaces del período', () => {
    dashboard({ data: admin, period: 'week' })
    const m = render('/?periodo=week')
    expect(useDashboard).toHaveBeenCalledWith('week', true)
    expect(useUnpaidPurchases).toHaveBeenCalledWith(true)
    expect(cardCount(m)).toBe(7)
    for (const label of CARDS) expect(m).toContain(label)
    expect(listCount(m)).toBe(3)
    expect(m).toContain('Compras con deuda')
    expect(m).toContain('aria-label="Período"')
    expect(m).toContain('aria-live="polite"')
    expect(m).toContain('Últimos 7 días · del 23 al 29 de diciembre')
    expect(m).toMatch(/data-card="Ventas totales"(?:(?!<\/a>).)*>17</)
    expect(m).not.toContain('$ 17')
    expect(m).toContain('Incluye las ventas pendientes')
    expect(has(m, '/movimientos?tipo=sale&fecha=custom&desde=2026-12-23&hasta=2026-12-29&excludeExchange=1')).toBe(true)
    expect(has(m, '/movimientos?tipo=pending&fecha=custom')).toBe(true)
    expect(has(m, '/movimientos?fecha=custom&desde=2026-12-23&hasta=2026-12-29&collected=1')).toBe(true)
    expect(has(m, '/movimientos?fecha=custom&desde=2026-12-23&hasta=2026-12-29&purchasePaid=1')).toBe(true)
    expect(has(m, '/movimientos?tipo=purchase_unpaid&fecha=custom')).toBe(true)
    expect(has(m, '/productos')).toBe(true)
    expect(has(m, '/productos?stock=low')).toBe(true)
    expect(m).not.toContain('Movimientos recientes')
  })

  it('cada fila abre su detalle; pie de Falta stock con umbral y desglose', () => {
    dashboard({ data: admin })
    const m = render()
    expect(has(m, '/movimientos/9')).toBe(true)
    expect(has(m, '/movimientos/4')).toBe(true)
    expect(has(m, '/productos/7')).toBe(true)
    expect(m).toContain('1 sin stock · 1 bajo el umbral')
    expect(m).toContain('Mostrando 2 de 2 · Umbral: 3 unidades o menos')
  })

  it('con más faltantes que filas, la tarjeta muestra solo el total', () => {
    dashboard({ data: { ...admin, current: { ...admin.current, stockShortage: { ...admin.current.stockShortage!, total: 9 } } } })
    const m = render()
    expect(m).not.toContain('bajo el umbral')
    expect(m).toContain('Mostrando 2 de 9')
  })

  it('botones: Compra, Egreso, Devolución y Producto', () => {
    dashboard({ data: admin })
    const m = render()
    for (const href of ['/ingreso', '/egreso', '/devoluciones', '/productos/nuevo']) expect(has(m, href)).toBe(true)
    expect(has(m, '/ventas/nueva')).toBe(false)
  })
})

describe('Inicio · vendedor', () => {
  it('2 tarjetas, 1 lista, sin selector ni costos, y no pide period', () => {
    auth.role = 'seller'
    dashboard({ data: seller })
    const m = render('/?periodo=year')
    expect(useDashboard).toHaveBeenCalledWith('today', false)
    expect(useUnpaidPurchases).toHaveBeenCalledWith(false)
    expect(cardCount(m)).toBe(2)
    expect(listCount(m)).toBe(1)
    expect(m).toContain('Ventas de hoy')
    expect(m).toContain('Hoy · martes 29 de diciembre')
    expect(m).not.toContain('aria-label="Período"')
    for (const hidden of ['Ingresos cobrados', 'Costos', 'Falta stock', 'Compras']) expect(m).not.toContain(hidden)
  })

  it('botones: Nueva venta y Devolución', () => {
    auth.role = 'seller'
    dashboard({ data: seller })
    const m = render()
    expect(has(m, '/ventas/nueva')).toBe(true)
    expect(has(m, '/devoluciones')).toBe(true)
    for (const href of ['/ingreso', '/egreso', '/productos/nuevo']) expect(has(m, href)).toBe(false)
  })
})

describe('Inicio · estados', () => {
  it('cargando: esqueleto, sin montos', () => {
    dashboard({ isLoading: true })
    debts(null)
    const m = render()
    expect(m).toContain('aria-busy="true"')
    expect(m).not.toContain('$ ')
  })

  it('error: botón Reintentar', () => {
    dashboard({ error: new Error('x') })
    const m = render()
    expect(m).toContain('Reintentar')
    expect(cardCount(m)).toBe(0)
    expect(m).toContain('aria-label="Período"')
  })

  it('vacío: cada lista con su estado y "Ver todas"', () => {
    dashboard({ data: empty })
    debts([])
    const m = render()
    expect(m).toContain('No hay ventas pendientes')
    expect(m).toContain('Todo con stock')
    expect(m).toContain('No hay compras con deuda')
    expect((m.match(/Ver todas/g) ?? []).length).toBeGreaterThanOrEqual(3)
  })

  it('cambiando de período: quedan los datos anteriores con indicador', () => {
    dashboard({ data: admin, period: 'today', isRefreshing: true })
    const m = render('/?periodo=month')
    expect(m).toContain('$ 30.000')
    expect(m).toContain('Actualizando…')
    // Los enlaces son del período de los datos que se ven.
    expect(has(m, '/movimientos?fecha=custom&desde=2026-12-29&hasta=2026-12-29&collected=1')).toBe(true)
  })
})

describe('hoja de período (mobile)', () => {
  it('cinco opciones, la elegida marcada', () => {
    const m = renderToStaticMarkup(createElement(PeriodSheet, { period: 'week', onChange: vi.fn(), onClose: vi.fn() }))
    for (const label of ['Hoy', 'Última semana', 'Último mes', 'Últimos 3 meses', 'Último año']) expect(m).toContain(label)
    expect((m.match(/role="radio"/g) ?? []).length).toBe(5)
    expect(m).toMatch(/aria-checked="true"[^>]*>(<[^>]+>)*Última semana/)
  })
})
