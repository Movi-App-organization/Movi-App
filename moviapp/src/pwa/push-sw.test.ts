import { describe, expect, it, vi } from 'vitest'
import source from '../../public/push-sw.js?raw'

type Handler = (event: unknown) => void
const ORIGIN = 'https://panel.test'

/** Carga push-sw.js con un `self` falso y devuelve sus manejadores. */
function load(windows: unknown[] = []) {
  const handlers: Record<string, Handler> = {}
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (name: string, handler: Handler) => void (handlers[name] = handler),
    registration: { showNotification: vi.fn().mockResolvedValue(undefined) },
    clients: { matchAll: vi.fn().mockResolvedValue(windows), openWindow: vi.fn().mockResolvedValue(null) },
  }
  new Function('self', source)(self)
  const fire = async (name: string, event: object) => {
    let work: Promise<unknown> | undefined
    handlers[name]({ ...event, waitUntil: (p: Promise<unknown>) => void (work = p) })
    await work
  }
  return { self, fire }
}

const click = (url?: string) => ({ notification: { close: vi.fn(), data: url ? { url } : null } })

describe('evento push', () => {
  it('muestra el título y el cuerpo del payload', async () => {
    const { self, fire } = load()
    await fire('push', { data: { json: () => ({ title: 'Tienda: deudas', body: 'Te deben $10' }) } })
    expect(self.registration.showNotification).toHaveBeenCalledWith('Tienda: deudas', {
      body: 'Te deben $10',
      icon: '/icon-192.png',
      data: { url: '/' },
    })
  })

  it.each([
    ['sin datos', null],
    ['JSON roto', { json: () => { throw new SyntaxError('roto') } }],
    ['JSON sin título', { json: () => ({}) }],
    ['JSON null', { json: () => null }],
  ])('con payload %s muestra igual un aviso genérico', async (_name, data) => {
    const { self, fire } = load()
    await fire('push', { data })
    expect(self.registration.showNotification).toHaveBeenCalledWith('Movi', expect.objectContaining({ body: 'Tenés un aviso nuevo.' }))
  })
})

describe('evento notificationclick', () => {
  it('sin ventanas abiertas, cierra el aviso y abre la url del payload', async () => {
    const { self, fire } = load()
    const event = click('/movimientos')
    await fire('notificationclick', event)
    expect(event.notification.close).toHaveBeenCalled()
    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/movimientos`)
  })

  it('sin ventanas y sin url abre el inicio', async () => {
    const { self, fire } = load()
    await fire('notificationclick', click())
    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`)
  })

  it('con la app abierta solo la enfoca, sin navegar', async () => {
    const open = { url: `${ORIGIN}/stock`, focus: vi.fn(), navigate: vi.fn() }
    const { self, fire } = load([open])
    const event = click('/movimientos')
    await fire('notificationclick', event)
    expect(event.notification.close).toHaveBeenCalled()
    expect(open.focus).toHaveBeenCalled()
    expect(open.navigate).not.toHaveBeenCalled()
    expect(self.clients.openWindow).not.toHaveBeenCalled()
  })

  it('una url de otro sitio abre el inicio', async () => {
    const { self, fire } = load()
    await fire('notificationclick', click('https://otro.test/x'))
    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`)
  })

})
