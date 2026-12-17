import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatShortDateTime, formatTime, formatWhen } from './format'

// El proceso corre en TZ=Asia/Tokyo (ver vitest.config.ts): todo debe salir en hora de Mendoza (UTC-3).
describe('fechas en hora de Mendoza', () => {
  it('formatea hora y fecha sin depender de la zona del dispositivo', () => {
    expect(new Date('2026-09-02T20:42:00Z').getHours()).toBe(5) // Tokio, a propósito
    expect(formatTime('2026-09-02T20:42:00Z')).toBe('17:42')
    expect(formatDate('2026-09-02T20:42:00Z')).toBe('02/09/2026')
    expect(formatDateTime('2026-09-02T20:42:00Z')).toBe('02/09/2026 · 17:42')
    expect(formatShortDateTime(new Date('2026-09-02T20:42:00Z'))).toBe('02/09 17:42')
  })
  it('cruza el día según Mendoza, no según UTC', () => {
    expect(formatDate('2026-09-03T01:30:00Z')).toBe('02/09/2026')
    expect(formatTime('2026-09-03T01:30:00Z')).toBe('22:30')
    expect(formatTime('2026-09-02T03:00:00Z')).toBe('00:00')
  })
  it('formatWhen: hoy, ayer, mismo año y otro año', () => {
    const now = new Date('2026-09-02T20:00:00Z')
    expect(formatWhen('2026-09-02T15:00:00Z', now)).toBe('Hoy 12:00')
    expect(formatWhen('2026-09-01T15:00:00Z', now)).toBe('Ayer 12:00')
    expect(formatWhen('2026-08-20T12:15:00Z', now)).toBe('20/08 09:15')
    expect(formatWhen('2025-09-02T13:40:00Z', now)).toBe('02/09/2025 10:40')
  })
})
