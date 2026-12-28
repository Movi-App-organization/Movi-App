import { describe, expect, it } from 'vitest'
import { ApiError, NetworkError, TimeoutError } from './api'
import { DOWNLOAD_ERROR_MESSAGE, FORBIDDEN_MESSAGE, getDownloadErrorMessage } from './errorMessage'

describe('getDownloadErrorMessage', () => {
  it('red y timeout: mensaje de descarga, sin mandar a revisar el historial', () => {
    expect(getDownloadErrorMessage(new NetworkError(false))).toBe(DOWNLOAD_ERROR_MESSAGE)
    expect(getDownloadErrorMessage(new TimeoutError(false))).toBe(DOWNLOAD_ERROR_MESSAGE)
    expect(DOWNLOAD_ERROR_MESSAGE).not.toMatch(/historial/i)
  })

  it('lo demás sigue las reglas comunes', () => {
    const tooLarge = new ApiError(400, { code: 'EXPORT_TOO_LARGE', message: 'Acotá las fechas' })
    expect(getDownloadErrorMessage(tooLarge)).toBe('Acotá las fechas')
    expect(getDownloadErrorMessage(new ApiError(403, { code: 'FORBIDDEN', message: 'x' }))).toBe(FORBIDDEN_MESSAGE)
    expect(getDownloadErrorMessage(new ApiError(500, { code: 'INTERNAL_ERROR', message: 'x' }))).toBe(DOWNLOAD_ERROR_MESSAGE)
  })
})
