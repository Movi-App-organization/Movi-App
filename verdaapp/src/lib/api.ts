import { tokenStore } from '../auth/tokenStore'
import { envResult } from '../config/env'

export type ApiErrorBody = {
  error: {
    code: string
    message: string
    details?: unknown
  }
}

export class ApiError extends Error {
  code: string
  status: number
  details?: unknown

  constructor(status: number, body: ApiErrorBody['error']) {
    super(body.message)
    this.name = 'ApiError'
    this.code = body.code
    this.status = status
    this.details = body.details
  }
}

/**
 * No hubo respuesta: red caída, servidor inalcanzable o conexión cortada. `maybeSaved` es true en
 * todo lo que no es un GET: el pedido pudo haber llegado y guardarse, así que NUNCA se reintenta solo.
 */
export class NetworkError extends Error {
  maybeSaved: boolean

  constructor(maybeSaved: boolean) {
    super('No hay conexión con el servidor.')
    this.name = 'NetworkError'
    this.maybeSaved = maybeSaved
  }
}

/** Pasaron REQUEST_TIMEOUT_MS sin terminar de recibir la respuesta (conexión o lectura del body). */
export class TimeoutError extends Error {
  maybeSaved: boolean

  constructor(maybeSaved: boolean) {
    super('El servidor tardó demasiado en responder.')
    this.name = 'TimeoutError'
    this.maybeSaved = maybeSaved
  }
}

export const REQUEST_TIMEOUT_MS = 15_000

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** false en el login: no manda token y un 401 no es "sesión vencida". Por defecto true. */
  auth?: boolean
}

/** Recibe el token con el que se hizo el pedido que devolvió 401. */
type UnauthorizedHandler = (sentToken: string) => void

let onUnauthorized: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  onUnauthorized = handler
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!envResult.ok) {
    throw new Error('La configuración de entorno es inválida.')
  }
  const { apiUrl } = envResult.env
  const { method = 'GET', body, auth = true } = options
  const maybeSaved = method !== 'GET'

  // El token se toma al armar el pedido: si cambia mientras vuela, un 401 viejo no cierra la sesión nueva.
  const sentToken = auth ? tokenStore.get() : null
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`

  // Un único reloj de 15 s que cubre la conexión Y la lectura del body.
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)

  let response: Response
  let text: string
  try {
    response = await fetch(`${apiUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    text = response.status === 204 ? '' : await response.text()
  } catch {
    throw timedOut ? new TimeoutError(maybeSaved) : new NetworkError(maybeSaved)
  } finally {
    clearTimeout(timer)
  }

  if (response.status === 204) {
    return undefined as T
  }

  let payload: unknown
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }

  if (!response.ok) {
    const errorBody =
      payload && typeof payload === 'object' && 'error' in payload
        ? (payload as ApiErrorBody).error
        : { code: 'UNKNOWN_ERROR', message: 'Ocurrió un error inesperado.' }

    if (response.status === 401 && sentToken) {
      onUnauthorized?.(sentToken)
    }
    throw new ApiError(response.status, errorBody)
  }

  return payload as T
}
