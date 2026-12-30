import { describe, expect, it } from 'vitest'
import { PERIODS, dashboardPath, periodRange, periodRangeText, readPeriod } from './period'

// 29/12 a la 01:00 UTC todavía es 28/12 en Mendoza.
const NOW = new Date('2026-12-29T15:00:00Z')

describe('período → API', () => {
  it('cinco valores, en orden', () => {
    expect(PERIODS.map((p) => p.value)).toEqual(['today', 'week', 'month', 'quarter', 'year'])
    expect(PERIODS.map((p) => p.label)).toEqual(['Hoy', 'Semana', 'Mes', '3 meses', 'Año'])
    expect(PERIODS.map((p) => p.sheetLabel)).toEqual(['Hoy', 'Última semana', 'Último mes', 'Últimos 3 meses', 'Último año'])
  })

  it('el admin manda period; el vendedor nunca', () => {
    expect(dashboardPath('quarter', true)).toBe('/dashboard?period=quarter')
    expect(dashboardPath('today', true)).toBe('/dashboard?period=today')
    expect(dashboardPath('quarter', false)).toBe('/dashboard')
  })

  it('la URL trae el período; si no o si es inválido, hoy', () => {
    expect(readPeriod(new URLSearchParams('periodo=month'))).toBe('month')
    expect(readPeriod(new URLSearchParams('periodo=siglo'))).toBe('today')
    expect(readPeriod(new URLSearchParams())).toBe('today')
  })
})

describe('período → from/to (días calendario de Mendoza, contando hoy)', () => {
  it.each([
    ['today', '2026-12-29'],
    ['week', '2026-12-23'],
    ['month', '2026-11-30'],
    ['quarter', '2026-10-01'],
    ['year', '2025-12-30'],
  ] as const)('%s', (period, from) => {
    expect(periodRange(period, NOW)).toEqual({ from, to: '2026-12-29' })
  })

  it('usa el día de Mendoza, no el de UTC', () => {
    expect(periodRange('today', new Date('2026-12-29T01:00:00Z'))).toEqual({ from: '2026-12-28', to: '2026-12-28' })
  })
})

describe('texto del rango', () => {
  it('hoy, con el día', () => {
    expect(periodRangeText('today', NOW)).toBe('Hoy · martes 29 de diciembre')
  })
  it('dentro del mismo mes', () => {
    expect(periodRangeText('week', NOW)).toBe('Últimos 7 días · del 23 al 29 de diciembre')
  })
  it('entre meses', () => {
    expect(periodRangeText('month', NOW)).toBe('Últimos 30 días · del 30 de noviembre al 29 de diciembre')
  })
  it('entre años', () => {
    expect(periodRangeText('year', NOW)).toBe('Últimos 365 días · del 30 de diciembre de 2025 al 29 de diciembre de 2026')
  })
})
