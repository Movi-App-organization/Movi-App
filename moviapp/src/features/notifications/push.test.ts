import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../auth/tokenStore'
import { memoryStorage } from '../../test/memoryStorage'
import { disablePush, disablePushOnLogout, enablePush, pushState, urlBase64ToBytes } from './push'

const ENDPOINT = 'https://push.test/abc'
const json = { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }
const noContent = () => new Response(null, { status: 204 })

function fakeBrowser({ permission = 'granted', subscribed = false } = {}) {
  const subscription = { endpoint: ENDPOINT, toJSON: () => json, unsubscribe: vi.fn().mockResolvedValue(true) }
  const pushManager = {
    subscribe: vi.fn().mockResolvedValue(subscription),
    getSubscription: vi.fn().mockResolvedValue(subscribed ? subscription : null),
  }
  const registration = { pushManager }
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve(registration), getRegistration: async () => registration } })
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', { requestPermission: vi.fn().mockResolvedValue(permission) })
  return { subscription, pushManager }
}

const calls = (f: ReturnType<typeof vi.fn>) =>
  (f.mock.calls as [string, RequestInit][]).map(([url, init]) => [
    init.method,
    new URL(url).pathname,
    JSON.parse(init.body as string),
  ])

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  tokenStore.clear()
  vi.unstubAllGlobals()
})

describe('estado del switch', () => {
  const base = { iosNotInstalled: false, supported: true, publicKey: 'k', permission: 'default' as const, subscribed: false }
  it.each([
    ['off', {}],
    ['on', { subscribed: true, permission: 'granted' as const }],
    ['blocked', { permission: 'denied' as const, subscribed: true }],
    ['unavailable', { publicKey: null, subscribed: true }],
    ['unsupported', { supported: false }],
    ['ios-not-installed', { iosNotInstalled: true, supported: false }],
  ])('%s', (expected, change) => {
    expect(pushState({ ...base, ...change })).toBe(expected)
  })
})

describe('clave pública', () => {
  it('convierte base64url sin relleno a bytes', () => {
    expect([...urlBase64ToBytes('-_8')]).toEqual([251, 255])
  })
})

describe('activar', () => {
  it('suscribe y manda solo endpoint y claves', async () => {
    const { pushManager } = fakeBrowser()
    const f = vi.fn().mockResolvedValue(noContent())
    vi.stubGlobal('fetch', f)
    expect(await enablePush('-_8')).toBe('granted')
    expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes('-_8') })
    expect(calls(f)).toEqual([['POST', '/api/v1/push/subscribe', { endpoint: ENDPOINT, keys: json.keys }]])
  })

  it.each(['denied', 'default'])('sin permiso (%s) no suscribe ni llama a la API', async (permission) => {
    const { pushManager } = fakeBrowser({ permission })
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect(await enablePush('-_8')).toBe(permission)
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(f).not.toHaveBeenCalled()
  })

  it('si la API falla, deshace la suscripción del navegador', async () => {
    const { subscription } = fakeBrowser()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sin red')))
    await expect(enablePush('-_8')).rejects.toThrow()
    expect(subscription.unsubscribe).toHaveBeenCalled()
  })
})

describe('desactivar', () => {
  it('desuscribe y borra en la API', async () => {
    const { subscription } = fakeBrowser({ subscribed: true })
    const f = vi.fn().mockResolvedValue(noContent())
    vi.stubGlobal('fetch', f)
    await disablePush()
    expect(subscription.unsubscribe).toHaveBeenCalled()
    expect(calls(f)).toEqual([['DELETE', '/api/v1/push/subscribe', { endpoint: ENDPOINT }]])
  })

  it('sin suscripción no llama a la API', async () => {
    fakeBrowser()
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    await disablePush()
    expect(f).not.toHaveBeenCalled()
  })

  it.each([401, 403, 500])('al cerrar sesión sigue aunque la API responda %i', async (status) => {
    fakeBrowser({ subscribed: true })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status })))
    await expect(disablePushOnLogout()).resolves.toBeUndefined()
  })

  it('al cerrar sesión manda el DELETE y además desuscribe el navegador', async () => {
    const { subscription } = fakeBrowser({ subscribed: true })
    const f = vi.fn().mockResolvedValue(noContent())
    vi.stubGlobal('fetch', f)
    await disablePushOnLogout()
    expect(calls(f)).toEqual([['DELETE', '/api/v1/push/subscribe', { endpoint: ENDPOINT }]])
    expect(subscription.unsubscribe).toHaveBeenCalled()
  })

  it('al cerrar sesión, si no puede desuscribir, igual manda el DELETE', async () => {
    const { subscription } = fakeBrowser({ subscribed: true })
    subscription.unsubscribe.mockRejectedValue(new Error('x'))
    const f = vi.fn().mockResolvedValue(noContent())
    vi.stubGlobal('fetch', f)
    await expect(disablePushOnLogout()).resolves.toBeUndefined()
    expect(calls(f)).toEqual([['DELETE', '/api/v1/push/subscribe', { endpoint: ENDPOINT }]])
  })

  it('al cerrar sesión sigue aunque falle el navegador', async () => {
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: () => Promise.reject(new Error('x')) } })
    vi.stubGlobal('PushManager', class {})
    vi.stubGlobal('Notification', {})
    await expect(disablePushOnLogout()).resolves.toBeUndefined()
  })
})
