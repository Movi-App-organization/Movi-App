import { apiFetch } from '../lib/api'
import type { BusinessSettings } from '../types/business-settings'

type RawSettings = { lowStockThreshold: number; suggestedMarkup: number }

const mapSettings = (raw: RawSettings): BusinessSettings => ({
  lowStockThreshold: raw.lowStockThreshold,
  suggestedMarkup: raw.suggestedMarkup,
})

/** Solo admin. Un error se propaga: nunca se muestran ceros en su lugar. */
export async function getBusinessSettings(): Promise<BusinessSettings> {
  return mapSettings(await apiFetch<RawSettings>('/business-settings'))
}

export async function saveBusinessSettings({ lowStockThreshold, suggestedMarkup }: BusinessSettings): Promise<BusinessSettings> {
  return mapSettings(
    await apiFetch<RawSettings>('/business-settings', { method: 'PUT', body: { lowStockThreshold, suggestedMarkup } }),
  )
}
