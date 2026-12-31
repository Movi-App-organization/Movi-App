import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { disablePush, enablePush, isIosNotInstalled, pushState, readBrowserSubscription } from '../features/notifications/push'
import { getPushPublicKey } from '../services/push-service'

const BROWSER_KEY = ['push', 'browser']

/** `state` es null mientras carga o si no se pudo pedir la clave con el switch apagado. */
export function usePushNotifications() {
  const qc = useQueryClient()
  const key = useQuery({ queryKey: ['push', 'public-key'], queryFn: getPushPublicKey })
  // Siempre del navegador, nunca un valor guardado: se vuelve a leer al entrar a la pantalla.
  const browser = useQuery({ queryKey: BROWSER_KEY, queryFn: readBrowserSubscription, staleTime: 0, gcTime: 0 })
  const refresh = () => qc.invalidateQueries({ queryKey: BROWSER_KEY })
  const enable = useMutation({ mutationFn: enablePush, onSettled: refresh })
  const disable = useMutation({ mutationFn: () => disablePush(), onSettled: refresh })

  const iosNotInstalled = isIosNotInstalled()
  const ready = browser.data && (key.data !== undefined || browser.data.subscribed)
  const state = iosNotInstalled
    ? ('ios-not-installed' as const)
    : ready
      ? pushState({
          iosNotInstalled,
          ...browser.data,
          publicKey: key.data,
          permission: browser.data.supported ? Notification.permission : 'default',
        })
      : null

  return { state, publicKey: key.data ?? null, loadError: key.error, reload: key.refetch, enable, disable }
}
