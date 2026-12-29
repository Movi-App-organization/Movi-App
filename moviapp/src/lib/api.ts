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
/** Una exportación grande tarda más que un pedido común. */
export const DOWNLOAD_TIMEOUT_MS = 60_000

/** Revisar o guardar una importación de hasta 1000 filas. */
export const IMPORT_TIMEOUT_MS = 60_000

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** false en el login: no manda token y un 401 no es "sesión vencida". Por defecto true. */
  auth?: boolean
  /** Por defecto REQUEST_TIMEOUT_MS. */
  timeoutMs?: number
}

/** Recibe el token con el que se hizo el pedido que devolvió 401. */
type UnauthorizedHandler = (sentToken: string) => void

let onUnauthorized: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  onUnauthorized = handler
}

type SendOptions = RequestOptions & { timeoutMs: number }

/**
 * Lo común de todo pedido: token, un único reloj que cubre la conexión Y la lectura del body, errores
 * de red y errores de la API. `read` lee el body solo cuando la respuesta es correcta.
 */
async function send<T>(
  path: string,
  { method = 'GET', body, auth = true, timeoutMs }: SendOptions,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  if (!envResult.ok) {
    throw new Error('La configuración de entorno es inválida.')
  }
  const { apiUrl } = envResult.env
  const maybeSaved = method !== 'GET'

  // El token se toma al armar el pedido: si cambia mientras vuela, un 401 viejo no cierra la sesión nueva.
  const sentToken = auth ? tokenStore.get() : null
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  let response: Response
  let data: T | undefined
  let errorText = ''
  try {
    response = await fetch(`${apiUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    if (response.ok) data = await read(response)
    else errorText = await response.text()
  } catch {
    throw timedOut ? new TimeoutError(maybeSaved) : new NetworkError(maybeSaved)
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const payload = parseJson(errorText)
    const errorBody =
      payload && typeof payload === 'object' && 'error' in payload
        ? (payload as ApiErrorBody).error
        : { code: 'UNKNOWN_ERROR', message: 'Ocurrió un error inesperado.' }

    if (response.status === 401 && sentToken) {
      onUnauthorized?.(sentToken)
    }
    throw new ApiError(response.status, errorBody)
  }

  return data as T
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return send(path, { timeoutMs: REQUEST_TIMEOUT_MS, ...options }, async (response) =>
    response.status === 204 ? (undefined as T) : (parseJson(await response.text()) as T),
  )
}

export type Download = { blob: Blob; filename: string }

/** Baja un archivo (GET). El nombre lo pone la API en `Content-Disposition`. */
export async function apiDownload(path: string): Promise<Download> {
  return send(path, { timeoutMs: DOWNLOAD_TIMEOUT_MS }, async (response) => ({
    filename: /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'export.csv',
    blob: await response.blob(),
  }))
}
