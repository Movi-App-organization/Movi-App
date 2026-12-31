import { apiFetch } from '../lib/api'

export type PushSubscriptionKeys = { endpoint: string; keys: { p256dh: string; auth: string } }

/** `null`: el push está apagado en el servidor. */
export async function getPushPublicKey(): Promise<string | null> {
  return (await apiFetch<{ publicKey: string | null }>('/push/public-key')).publicKey
}

export async function savePushSubscription({ endpoint, keys }: PushSubscriptionKeys): Promise<void> {
  await apiFetch<void>('/push/subscribe', {
    method: 'POST',
    body: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
  })
}

export async function deletePushSubscription(endpoint: string, timeoutMs?: number): Promise<void> {
  await apiFetch<void>('/push/subscribe', { method: 'DELETE', body: { endpoint }, timeoutMs })
}
