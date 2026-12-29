import type { BusinessSettings } from '../../types/business-settings'

export type SettingsForm = { markup: string; thresholdOn: boolean; threshold: string }

/** Solo dígitos, hasta 3 (0 a 999). */
export const cleanDigits = (text: string) => text.replace(/\D/g, '').slice(0, 3)

export const toForm = (s: BusinessSettings): SettingsForm => ({
  markup: String(s.suggestedMarkup),
  thresholdOn: s.lowStockThreshold > 0,
  threshold: s.lowStockThreshold > 0 ? String(s.lowStockThreshold) : '',
})

export function toggleThreshold(f: SettingsForm): SettingsForm {
  if (f.thresholdOn) return { ...f, thresholdOn: false }
  return { ...f, thresholdOn: true, threshold: Number(f.threshold) > 0 ? f.threshold : '1' }
}

/** Escribir 0 apaga el interruptor. Vacío se puede dejar mientras se escribe. */
export function typeThreshold(f: SettingsForm, text: string): SettingsForm {
  const value = cleanDigits(text)
  if (value !== '' && Number(value) === 0) return { ...f, thresholdOn: false, threshold: '' }
  return { ...f, threshold: value }
}

/** `null` = no se puede guardar: activado y sin unidades. Ganancia vacía = 0. */
export function toSettings(f: SettingsForm): BusinessSettings | null {
  if (f.thresholdOn && !f.threshold) return null
  return { suggestedMarkup: Number(f.markup), lowStockThreshold: f.thresholdOn ? Number(f.threshold) : 0 }
}
