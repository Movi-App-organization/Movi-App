/** La operación necesita un endpoint que todavía no existe. Nunca se simula un éxito. */
export class ApiNotConnectedError extends Error {
  endpoint: string

  constructor(endpoint: string) {
    super(`API no conectada: ${endpoint}`)
    this.name = 'ApiNotConnectedError'
    this.endpoint = endpoint
  }
}

export const SAVE_ERROR_MESSAGE = 'No se pudo guardar. Intentá de nuevo.'
