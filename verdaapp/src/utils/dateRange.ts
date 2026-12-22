import type { MovementFilters } from '../types/movements'

/** Todas las fechas del Historial (rangos, rótulos "Hoy"/"Ayer", horas) se arman en la zona de Mendoza. */
export const TIME_ZONE = 'America/Argentina/Mendoza'

const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const timeFmt = new Intl.DateTimeFormat('es-AR', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const labelFmt = new Intl.DateTimeFormat('es-AR', { timeZone: TIME_ZONE, weekday: 'long', day: '2-digit', month: '2-digit' })

/** "2026-11-26" para un instante, en hora de Mendoza. */
export function toYmd(d: Date | string): string {
  return ymdFmt.format(typeof d === 'string' ? new Date(d) : d)
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** "17:42" en hora de Mendoza. */
export function formatTimeMendoza(iso: string): string {
  return timeFmt.format(new Date(iso))
}

/** Fechas (inclusivas) que se mandan a la API según el rango elegido. */
export function resolveRange(
  f: Pick<MovementFilters, 'range' | 'from' | 'to'>,
  now: Date = new Date(),
): { from: string | null; to: string | null } {
  const today = toYmd(now)
  switch (f.range) {
    case 'today':
      return { from: today, to: today }
    case '7d':
      return { from: addDays(today, -6), to: today }
    case 'month':
      return { from: `${today.slice(0, 8)}01`, to: today }
    case 'custom':
      return { from: f.from || null, to: f.to || null }
  }
}

/** "Hoy · jueves 26/11", "Ayer · miércoles 25/11", "viernes 20/11" (con año si no es el actual). */
export function dayLabel(ymd: string, now: Date = new Date()): string {
  const today = toYmd(now)
  const parts = labelFmt.formatToParts(new Date(`${ymd}T12:00:00-03:00`))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const base = `${get('weekday')} ${get('day')}/${get('month')}`
  if (ymd === today) return `Hoy · ${base}`
  if (ymd === addDays(today, -1)) return `Ayer · ${base}`
  return ymd.slice(0, 4) === today.slice(0, 4) ? base : `${base}/${ymd.slice(0, 4)}`
}

export type DayGroup<T> = { key: string; label: string; items: T[] }

/** Agrupa (ya ordenados, nuevos primero) por día de Mendoza. */
export function groupByDay<T extends { createdAt: string }>(items: T[], now: Date = new Date()): DayGroup<T>[] {
  const groups: DayGroup<T>[] = []
  for (const item of items) {
    const key = toYmd(item.createdAt)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(item)
    else groups.push({ key, label: dayLabel(key, now), items: [item] })
  }
  return groups
}

const dmFmt = new Intl.DateTimeFormat('es-AR', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit' })
const longFmt = new Intl.DateTimeFormat('es-AR', { timeZone: TIME_ZONE, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })

/** "26/11 19:10" en hora de Mendoza. */
export function formatDateTimeMendoza(iso: string): string {
  return `${dmFmt.format(new Date(iso))} ${formatTimeMendoza(iso)}`
}

/** "Jueves 26/11/2026 · 18:46" en hora de Mendoza. */
export function formatLongWhen(iso: string): string {
  const w = longFmt.format(new Date(iso))
  return `${w.charAt(0).toUpperCase()}${w.slice(1).replace(/^([^,\s]+),?\s/, '$1 ')} · ${formatTimeMendoza(iso)}`
}
