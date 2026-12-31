import { deletePushSubscription, savePushSubscription } from '../../services/push-service'
import type { PushSubscriptionKeys } from '../../services/push-service'

export type PushState = 'ios-not-installed' | 'unsupported' | 'unavailable' | 'blocked' | 'on' | 'off'

/** El orden importa: en Safari de iPhone sin instalar ni siquiera existe PushManager. */
export function pushState(input: {
  iosNotInstalled: boolean
  supported: boolean
  publicKey: string | null | undefined
  permission: NotificationPermission
  subscribed: boolean
}): PushState {
  if (input.iosNotInstalled) return 'ios-not-installed'
  if (!input.supported) return 'unsupported'
  if (input.publicKey === null) return 'unavailable'
  if (input.permission === 'denied') return 'blocked'
  return input.subscribed ? 'on' : 'off'
}

/** iPhone o iPad (que se presenta como Mac táctil) abierto en el navegador y no desde el ícono. */
export function isIosNotInstalled(): boolean {
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  if (!ios) return false
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  return !standalone
}

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis
}

/** La clave VAPID llega en base64url y `subscribe` la pide en bytes. */
export function urlBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

const READY_TIMEOUT_MS = 5_000

/** `ready` no resuelve nunca si no hay service worker (por ejemplo con `vite dev`). */
function readyRegistration(): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), READY_TIMEOUT_MS)),
  ])
}

/** Suscripción real del navegador. `supported: false` si no hay service worker. */
export async function readBrowserSubscription(): Promise<{ supported: boolean; subscribed: boolean }> {
  if (!isPushSupported()) return { supported: false, subscribed: false }
  const registration = await readyRegistration()
  if (!registration) return { supported: false, subscribed: false }
  return { supported: true, subscribed: (await registration.pushManager.getSubscription()) !== null }
}

/** El permiso se pide ANTES de cualquier otra espera: Safari solo lo acepta junto al toque. */
export async function enablePush(publicKey: string): Promise<NotificationPermission> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission
  const registration = await readyRegistration()
  if (!registration) throw new Error('No hay service worker.')
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToBytes(publicKey),
  })
  try {
    await savePushSubscription(subscription.toJSON() as PushSubscriptionKeys)
  } catch (err) {
    // Sin registro en el servidor no llegan avisos: el switch no puede quedar encendido.
    await subscription.unsubscribe()
    throw err
  }
  return permission
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

/** Si el DELETE falla no se avisa: el navegador ya no recibe y la API borra la fila al fallar el envío. */
export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription()
  if (!subscription) return
  await subscription.unsubscribe()
  await deletePushSubscription(subscription.endpoint).catch(() => {})
}

const LOGOUT_TIMEOUT_MS = 4_000

/**
 * Para cerrar sesión: DELETE y unsubscribe se intentan los dos aunque uno falle. Nunca rechaza ni
 * demora el cierre más que el tiempo del pedido.
 */
export async function disablePushOnLogout(): Promise<void> {
  try {
    const subscription = await currentSubscription()
    if (!subscription) return
    await Promise.allSettled([
      deletePushSubscription(subscription.endpoint, LOGOUT_TIMEOUT_MS),
      subscription.unsubscribe(),
    ])
  } catch {
    // Cerrar sesión no puede depender de esto.
  }
}
