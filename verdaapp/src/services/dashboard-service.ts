import { apiFetch } from '../lib/api'
import { mapDashboard } from './dashboard-mappers'
import type { RawDashboard } from './dashboard-mappers'
import type { Dashboard } from '../types/dashboard'

/** Resumen de Inicio. Un error se propaga: nunca se muestran ceros en su lugar. */
export async function getDashboard(): Promise<Dashboard> {
  return mapDashboard(await apiFetch<RawDashboard>('/dashboard'))
}
