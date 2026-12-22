export type Tone = 'success' | 'danger' | 'warning' | 'muted'
const TONE: Record<Tone, string> = {
  success: 'text-success-700',
  danger: 'text-danger-700',
  warning: 'text-warning-700',
  muted: 'text-text-muted',
}
export const toneClass = (t?: Tone) => (t ? TONE[t] : '')

/** Todo lo que se tacha cuando el movimiento está anulado. */
export const STRIKE = 'group-data-[voided=true]:line-through'

