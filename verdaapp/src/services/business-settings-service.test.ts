import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { memoryStorage } from '../test/memoryStorage'
import { getBusinessSettings, saveBusinessSettings } from './business-settings-service'

const settings = { lowStockThreshold: 3, suggestedMarkup: 60 }
const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

describe('configuración del negocio', () => {
  it('convierte la respuesta al tipo, sin campos de más', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ ...settings, extra: 1 })))
    expect(await getBusinessSettings()).toEqual(settings)
  })
  it('guarda con PUT y manda los dos campos', async () => {
    const f = vi.fn().mockResolvedValue(reply(settings))
    vi.stubGlobal('fetch', f)
    await saveBusinessSettings(settings)
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect([new URL(url).pathname, init.method, JSON.parse(init.body as string)]).toEqual(['/api/v1/business-settings', 'PUT', settings])
  })
})
