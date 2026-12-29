import { ApiError } from '../../../lib/api'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../../../lib/errorMessage'
import type { ImportError, ImportPreview, ImportResult, ImportRow } from '../../../types/import'

export const CHECK_ERROR_MESSAGE = 'No pudimos revisar el archivo. Intentá de nuevo'

export type ImportState =
  | { step: 'start'; error?: string }
  | { step: 'checking' }
  | { step: 'checkFailed'; rows: ImportRow[]; message: string }
  | { step: 'preview'; rows: ImportRow[]; preview: ImportPreview; notice?: string }
  | { step: 'confirming'; rows: ImportRow[]; preview: ImportPreview }
  | { step: 'unconfirmed'; message: string }
  | { step: 'done'; result: ImportResult }

export async function checkRows(
  rows: ImportRow[],
  check: (rows: ImportRow[]) => Promise<ImportPreview>,
): Promise<ImportState> {
  try {
    return { step: 'preview', rows, preview: await check(rows) }
  } catch (err) {
    // Es un POST, pero no guarda: red y timeout no pueden hablar de "se guardó".
    return { step: 'checkFailed', rows, message: getErrorMessage(err instanceof ApiError ? err : null, CHECK_ERROR_MESSAGE) }
  }
}

export async function confirmRows(
  rows: ImportRow[],
  preview: ImportPreview,
  confirm: (rows: ImportRow[]) => Promise<ImportResult>,
  invalidate: () => void,
): Promise<ImportState> {
  try {
    const result = await confirm(rows)
    invalidate()
    return { step: 'done', result }
  } catch (err) {
    // Sin respuesta, o un 5xx (un proxy puede cortar después de guardar): no se sabe. Nunca se reintenta.
    if (!(err instanceof ApiError) || err.status >= 500) {
      invalidate()
      return { step: 'unconfirmed', message: NOT_CONFIRMED_MESSAGE }
    }
    if ((err.code === 'IMPORT_INVALID' || err.code === 'DUPLICATE') && Array.isArray(err.details)) {
      return { step: 'preview', rows, preview: { ...preview, ok: false, errors: err.details as ImportError[] } }
    }
    return { step: 'preview', rows, preview, notice: getErrorMessage(err) }
  }
}

/** Contra el doble envío: el estado tarda un render en deshabilitar el botón; el ref, nada. */
export async function runOnce(lock: { current: boolean }, action: () => Promise<void>) {
  if (lock.current) return
  lock.current = true
  try {
    await action()
  } finally {
    lock.current = false
  }
}
