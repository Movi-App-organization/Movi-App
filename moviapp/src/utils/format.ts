/** "$ 248.300" (es-AR, sin decimales). */
export function formatMoney(n: number): string {
  const rounded = Math.round(Math.abs(n))
  const grouped = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${n < 0 ? '-' : ''}$ ${grouped}`
}

/** "Jueves 26 de noviembre" */
export function formatDateTitle(d: Date): string {
  const parts = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).formatToParts(d)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const weekday = get('weekday')
  const cap = weekday.charAt(0).toUpperCase() + weekday.slice(1)
  return `${cap} ${get('day')} de ${get('month')}`
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "17:42" */
export function formatTime(iso: string): string {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "02/09/2026" */
export function formatDate(iso: string): string {
  const d = new Date(iso)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}

/** "Hoy 17:42" · "Ayer 19:02" · "20/11 09:15" · "02/09/2025 10:40" */
export function formatWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso)
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000)
  const time = formatTime(iso)
  if (days === 0) return `Hoy ${time}`
  if (days === 1) return `Ayer ${time}`
  const dm = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
  return d.getFullYear() === now.getFullYear() ? `${dm} ${time}` : `${dm}/${d.getFullYear()} ${time}`
}
