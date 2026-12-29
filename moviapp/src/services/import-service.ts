import { apiDownload, apiFetch, IMPORT_TIMEOUT_MS } from '../lib/api'
import type { ImportPreview, ImportResult, ImportRow } from '../types/import'

export const downloadImportTemplate = () => apiDownload('/products/import/template')

const post = <T>(path: string, rows: ImportRow[]) =>
  apiFetch<T>(path, { method: 'POST', body: { rows }, timeoutMs: IMPORT_TIMEOUT_MS })

/** No guarda nada: valida el archivo y lo resume. */
export const previewImport = (rows: ImportRow[]) => post<ImportPreview>('/products/import?dryRun=true', rows)

export const confirmImport = (rows: ImportRow[]) => post<ImportResult>('/products/import', rows)
