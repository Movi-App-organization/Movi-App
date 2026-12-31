/* Avisos push. Lo carga el service worker generado por vite-plugin-pwa con importScripts. */
const FALLBACK = { title: 'Movi', body: 'Tenés un aviso nuevo.', url: '/' }

/** Payload vacío o roto: se devuelve el aviso genérico, nunca un error. */
function readPayload(data) {
  let raw = null
  try {
    raw = data ? data.json() : null
  } catch {
    raw = null
  }
  const text = (value, fallback) => (typeof value === 'string' && value ? value : fallback)
  return {
    title: text(raw?.title, FALLBACK.title),
    body: text(raw?.body, FALLBACK.body),
    url: text(raw?.url, FALLBACK.url),
  }
}

/** Solo direcciones de la propia app: una url externa abre el inicio. */
function appUrl(path) {
  const url = new URL(path, self.location.origin)
  return url.origin === self.location.origin ? url.href : `${self.location.origin}/`
}

/** Con la app abierta solo se enfoca: navegar podría perder un formulario a medio cargar. */
async function openApp(url) {
  const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return open ? open.focus() : self.clients.openWindow(url)
}

// SIEMPRE se muestra una notificación: si no, Safari/iOS revoca el permiso.
self.addEventListener('push', (event) => {
  const { title, body, url } = readPayload(event.data)
  event.waitUntil(
    self.registration.showNotification(title, { body, icon: '/icon-192.png', data: { url } }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openApp(appUrl(event.notification.data?.url ?? '/')))
})
