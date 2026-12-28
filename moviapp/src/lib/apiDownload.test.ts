import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, DOWNLOAD_TIMEOUT_MS, NetworkError, TimeoutError, apiDownload, setUnauthorizedHandler } from './api'
import { tokenStore } from '../auth/tokenStore'
import { memoryStorage } from '../test/memoryStorage'

const csv = (disposition?: string) =>
  new Response('\uFEFFa;b\r\n', {
    status: 200,
    headers: { 'Content-Type': 'text/csv; charset=utf-8', ...(disposition ? { 'Content-Disposition': disposition } : {}) },
  })
const error = (status: number, code: string, details?: unknown) =>
  new Response(JSON.stringify({ error: { code, message: 'mensaje', details } }), { status })

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.clear()
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  setUnauthorizedHandler(null)
})

describe('apiDownload', () => {
  it('manda el token y devuelve el archivo con el nombre de Content-Disposition', async () => {
    const f = vi.fn().mockResolvedValue(csv('attachment; filename="productos-2026-12-28.csv"'))
    vi.stubGlobal('fetch', f)
    const { blob, filename } = await apiDownload('/products/export')

    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/products/export')
    expect((f.mock.calls[0][1].headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(filename).toBe('productos-2026-12-28.csv')
    // Los bytes llegan tal cual, con el BOM.
    expect([...new Uint8Array(await blob.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  })

  it('sin Content-Disposition usa export.csv', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(csv()))
    await expect(apiDownload('/x')).resolves.toMatchObject({ filename: 'export.csv' })
  })

  it('un error de la API llega como ApiError, con code y details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(error(400, 'EXPORT_TOO_LARGE', { limit: 10000 })))
    await expect(apiDownload('/x')).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'EXPORT_TOO_LARGE',
      details: { limit: 10000 },
    })
  })

  it('un 401 cierra la sesión', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(error(401, 'UNAUTHORIZED')))
    await expect(apiDownload('/x')).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledWith('tok')
  })

  it('red caída: NetworkError sin "quizás se guardó"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')))
    await expect(apiDownload('/x')).rejects.toBeInstanceOf(NetworkError)
    await expect(apiDownload('/x')).rejects.toMatchObject({ maybeSaved: false })
  })

  it('espera 60 s antes de cortar', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('abort')))),
      ),
    )
    let failure: unknown
    void apiDownload('/x').catch((err) => (failure = err))

    expect(DOWNLOAD_TIMEOUT_MS).toBe(60_000)
    await vi.advanceTimersByTimeAsync(DOWNLOAD_TIMEOUT_MS - 1)
    expect(failure).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(failure).toBeInstanceOf(TimeoutError)
  })
})
