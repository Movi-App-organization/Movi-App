import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, REQUEST_TIMEOUT_MS, TimeoutError, apiFetch, setUnauthorizedHandler } from './api'
import { tokenStore } from '../auth/tokenStore'
import { memoryStorage } from '../test/memoryStorage'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  setUnauthorizedHandler(null)
})

describe('apiFetch', () => {
  it('manda el token del tokenStore', async () => {
    tokenStore.set('tok')
    const f = vi.fn().mockResolvedValue(json(200, { ok: true }))
    vi.stubGlobal('fetch', f)
    await apiFetch('/x')
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/x')
    expect((f.mock.calls[0][1].headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })
  it('un 401 en login (auth:false) no ejecuta el handler', async () => {
    tokenStore.set('tok')
    const h = vi.fn()
    setUnauthorizedHandler(h)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'x' } })))
    await expect(apiFetch('/auth/login', { method: 'POST', body: {}, auth: false })).rejects.toBeInstanceOf(ApiError)
    expect(h).not.toHaveBeenCalled()
  })
  it('un 401 con sesión llama al handler con el token enviado', async () => {
    tokenStore.set('tok')
    const h = vi.fn()
    setUnauthorizedHandler(h)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } })))
    await expect(apiFetch('/x')).rejects.toBeInstanceOf(ApiError)
    expect(h).toHaveBeenCalledWith('tok')
  })
  it('red caída: NetworkError, maybeSaved solo si no es GET', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')))
    await expect(apiFetch('/x')).rejects.toMatchObject({ name: 'NetworkError', maybeSaved: false })
    await expect(apiFetch('/x', { method: 'POST', body: {} })).rejects.toMatchObject({ maybeSaved: true })
    await expect(apiFetch('/x')).rejects.toBeInstanceOf(NetworkError)
  })
  it('no reintenta solo', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('fail'))
    vi.stubGlobal('fetch', f)
    await expect(apiFetch('/x', { method: 'POST', body: {} })).rejects.toBeInstanceOf(NetworkError)
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('timeout de 15 s cuando no hay respuesta', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal?.addEventListener('abort', () => rej(new Error('abort'))))),
    )
    const p = apiFetch('/x', { method: 'POST', body: {} })
    const assertion = expect(p).rejects.toBeInstanceOf(TimeoutError)
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1)
    await assertion
  })
  it('el timeout también cubre la lectura del body', async () => {
    vi.useFakeTimers()
    const hang = (signal: AbortSignal) => new Promise<string>((_r, rej) => signal.addEventListener('abort', () => rej(new Error('abort'))))
    vi.stubGlobal(
      'fetch',
      vi.fn((_u: string, init: RequestInit) =>
        Promise.resolve({ status: 200, ok: true, text: () => hang(init.signal as AbortSignal) } as unknown as Response),
      ),
    )
    const p = apiFetch('/x')
    const assertion = expect(p).rejects.toBeInstanceOf(TimeoutError)
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1)
    await assertion
  })
})
