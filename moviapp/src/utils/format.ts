import { TIME_ZONE, toYmd } from './dateRange'

/** "$ 248.300" (es-AR, sin decimales). */
export function formatMoney(n: number): string {
  const rounded = Math.round(Math.abs(n))
  const grouped = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${n < 0 ? '-' : ''}$ ${grouped}`
}

/**
 * Toda fecha y hora que ve el usuario se muestra en hora de Mendoza (America/Argentina/Mendoza),
 * sin importar la zona horaria del dispositivo.
 */
const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function mendozaParts(value: Date | string) {
  const parts = partsFmt.formatToParts(typeof value === 'string' ? new Date(value) : value)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') }
}

/** "Jueves 26 de noviembre" */
export function formatDateTitle(d: Date): string {
  const parts = new Intl.DateTimeFormat('es-AR', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).formatToParts(d)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const weekday = get('weekday')
  const cap = weekday.charAt(0).toUpperCase() + weekday.slice(1)
  return `${cap} ${get('day')} de ${get('month')}`
}

/** "17:42" */
export function formatTime(iso: string): string {
  const p = mendozaParts(iso)
  return `${p.hour}:${p.minute}`
}

/** "02/09/2026" */
export function formatDate(iso: string): string {
  const p = mendozaParts(iso)
  return `${p.day}/${p.month}/${p.year}`
}

/** "02/09/2026 · 17:42" */
export function formatDateTime(value: Date | string): string {
  const p = mendozaParts(value)
  return `${p.day}/${p.month}/${p.year} · ${p.hour}:${p.minute}`
}

/** "02/09 17:42" (sin año): para "Vendedor: X · 02/09 17:42". */
export function formatShortDateTime(value: Date | string): string {
  const p = mendozaParts(value)
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`
}

/** Días de calendario entre dos fechas "AAAA-MM-DD". */
function daysBetween(fromYmd: string, toYmd_: string): number {
  const ms = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((ms(toYmd_) - ms(fromYmd)) / 86_400_000)
}

/** "Hoy 17:42" · "Ayer 19:02" · "20/11 09:15" · "02/09/2025 10:40" (días y año según Mendoza) */
export function formatWhen(iso: string, now: Date = new Date()): string {
  const days = daysBetween(toYmd(iso), toYmd(now))
  const time = formatTime(iso)
  if (days === 0) return `Hoy ${time}`
  if (days === 1) return `Ayer ${time}`
  const p = mendozaParts(iso)
  const dm = `${p.day}/${p.month}`
  return p.year === toYmd(now).slice(0, 4) ? `${dm} ${time}` : `${dm}/${p.year} ${time}`
}

/** "$ 100" o, si las variantes tienen precios distintos, "desde $ 100". */
export function formatPriceFrom(min: number, max: number): string {
  return max > min ? `desde ${formatMoney(min)}` : formatMoney(min)
}
