import { TIME_ZONE, addDays, toYmd } from './dateRange'

export type Period = 'today' | 'week' | 'month' | 'quarter' | 'year'

/** Los días de cada período cuentan hoy, igual que en la API. */
export const PERIODS: { value: Period; label: string; sheetLabel: string; rangeLabel: string; days: number }[] = [
  { value: 'today', label: 'Hoy', sheetLabel: 'Hoy', rangeLabel: 'Hoy', days: 1 },
  { value: 'week', label: 'Semana', sheetLabel: 'Última semana', rangeLabel: 'Últimos 7 días', days: 7 },
  { value: 'month', label: 'Mes', sheetLabel: 'Último mes', rangeLabel: 'Últimos 30 días', days: 30 },
  { value: 'quarter', label: '3 meses', sheetLabel: 'Últimos 3 meses', rangeLabel: 'Últimos 90 días', days: 90 },
  { value: 'year', label: 'Año', sheetLabel: 'Último año', rangeLabel: 'Últimos 365 días', days: 365 },
]

const meta = (period: Period) => PERIODS.find((p) => p.value === period)!

/** El período elegido vive en ?periodo= para que "Atrás" desde una lista lo conserve. */
export function readPeriod(params: URLSearchParams): Period {
  const value = params.get('periodo')
  return PERIODS.find((p) => p.value === value)?.value ?? 'today'
}

/** El vendedor no manda período: la API siempre le responde con el día. */
export const dashboardPath = (period: Period, isAdmin: boolean) => (isAdmin ? `/dashboard?period=${period}` : '/dashboard')

/** Días de calendario de Mendoza, inclusivos. */
export function periodRange(period: Period, now: Date = new Date()): { from: string; to: string } {
  const to = toYmd(now)
  return { from: addDays(to, 1 - meta(period).days), to }
}

const longParts = new Intl.DateTimeFormat('es-AR', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

function parts(ymd: string) {
  const all = longParts.formatToParts(new Date(`${ymd}T12:00:00-03:00`))
  const get = (type: string) => all.find((p) => p.type === type)?.value ?? ''
  return { weekday: get('weekday'), day: get('day'), month: get('month'), year: get('year') }
}

/** "Hoy · martes 29 de diciembre" o "Últimos 7 días · del 23 al 29 de diciembre". */
export function periodRangeText(period: Period, now: Date = new Date()): string {
  const { from, to } = periodRange(period, now)
  const a = parts(from)
  const b = parts(to)
  const { rangeLabel } = meta(period)
  if (period === 'today') return `${rangeLabel} · ${b.weekday} ${b.day} de ${b.month}`
  if (a.year !== b.year) return `${rangeLabel} · del ${a.day} de ${a.month} de ${a.year} al ${b.day} de ${b.month} de ${b.year}`
  const start = a.month === b.month ? a.day : `${a.day} de ${a.month}`
  return `${rangeLabel} · del ${start} al ${b.day} de ${b.month}`
}
