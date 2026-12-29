import { ApiError, NetworkError, TimeoutError } from './api'

export const GENERIC_ERROR_MESSAGE = 'Ocurrió un error inesperado. Intentá de nuevo.'
export const NOT_CONFIRMED_MESSAGE = 'No pudimos confirmar si se guardó. Revisá el historial antes de repetirlo'
export const NO_CONNECTION_MESSAGE = 'No hay conexión. Intentá de nuevo'
export const TIMEOUT_MESSAGE = 'El servidor tardó demasiado en responder. Intentá de nuevo'
export const FORBIDDEN_MESSAGE = 'No tenés permiso para esta acción'

export const DOWNLOAD_ERROR_MESSAGE = 'No pudimos descargar el archivo. Intentá de nuevo'

/** Primer `details[].message` de un VALIDATION_ERROR (el mensaje general solo dice "Datos de entrada inválidos"). */
function firstDetailMessage(details: unknown): string | null {
  if (!Array.isArray(details)) return null
  for (const d of details) {
    const m = d && typeof d === 'object' ? (d as { message?: unknown }).message : null
    if (typeof m === 'string' && m.trim()) return m
  }
  return null
}

/**
 * Único lugar que decide qué texto ve el usuario ante un error de la API.
 *  - Red caída o timeout: si era un guardado (no GET), no sabemos si se guardó; si no, "no hay conexión".
 *  - 403: sin permiso. 409, 413 y 422: el mensaje de la API. 429: el de la API.
 *  - 400 VALIDATION_ERROR: el primer detalle. Otros 400: el mensaje de la API.
 *  - 500 y todo lo demás: `fallback` (por defecto, un mensaje genérico).
 */
export function getErrorMessage(err: unknown, fallback: string = GENERIC_ERROR_MESSAGE): string {
  if (err instanceof NetworkError) return err.maybeSaved ? NOT_CONFIRMED_MESSAGE : NO_CONNECTION_MESSAGE
  if (err instanceof TimeoutError) return err.maybeSaved ? NOT_CONFIRMED_MESSAGE : TIMEOUT_MESSAGE
  if (!(err instanceof ApiError)) return fallback

  switch (err.status) {
    case 403:
      return FORBIDDEN_MESSAGE
    case 409:
    case 413:
    case 422:
    case 429:
      return err.message || fallback
    case 400:
      return (err.code === 'VALIDATION_ERROR' ? firstDetailMessage(err.details) : null) ?? (err.message || fallback)
    default:
      return fallback
  }
}

/** Mensaje del login: sin red, nunca "No pudimos confirmar si se guardó". */
export function getLoginErrorMessage(err: unknown): string {
  if (err instanceof NetworkError) return NO_CONNECTION_MESSAGE
  if (err instanceof TimeoutError) return TIMEOUT_MESSAGE
  // Un 401 acá es "credenciales inválidas": el mensaje de la API.
  if (err instanceof ApiError && err.status === 401) return err.message
  return getErrorMessage(err, 'No se pudo iniciar sesión. Intentá de nuevo.')
}

/** Mensaje de una exportación: es una lectura, así que red y timeout no hablan de guardados. */
export function getDownloadErrorMessage(err: unknown): string {
  if (err instanceof NetworkError || err instanceof TimeoutError) return DOWNLOAD_ERROR_MESSAGE
  return getErrorMessage(err, DOWNLOAD_ERROR_MESSAGE)
}
