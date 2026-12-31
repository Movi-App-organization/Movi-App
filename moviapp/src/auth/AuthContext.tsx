import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { envResult } from '../config/env'
import { disablePushOnLogout } from '../features/notifications/push'
import { ApiError, apiFetch, setUnauthorizedHandler } from '../lib/api'
import { queryClient } from '../lib/queryClient'
import { forgetUser, rememberUser } from './drafts'
import { AuthContext } from './context'
import type { AuthContextValue, AuthStatus } from './context'
import { tokenStore } from './tokenStore'
import type { LoginResponse, Session } from './types'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>(() => (tokenStore.get() ? 'loading' : 'unauthenticated'))
  const [attempt, setAttempt] = useState(0)

  /** La sesión venció (401): sin token ni caché, pero los borradores quedan para el mismo usuario. */
  const expireSession = useCallback(() => {
    tokenStore.clear()
    queryClient.clear()
    setSession(null)
    setStatus('unauthenticated')
  }, [])

  /** Cierre manual: además se borran los borradores y el recuerdo del último usuario. */
  const logout = useCallback(async () => {
    // Primero, mientras todavía hay token: este dispositivo deja de recibir avisos.
    await disablePushOnLogout()
    tokenStore.clear()
    queryClient.clear()
    forgetUser()
    setSession(null)
    setStatus('unauthenticated')
  }, [])

  useEffect(() => {
    // Un 401 cierra la sesión solo si el token del pedido sigue siendo el actual: una respuesta
    // vieja no puede cerrar una sesión nueva.
    setUnauthorizedHandler((sentToken) => {
      if (tokenStore.get() === sentToken) expireSession()
    })
    return () => setUnauthorizedHandler(null)
  }, [expireSession])

  useEffect(() => {
    // Sin token, el estado inicial ('unauthenticated') ya se calculó en useState. Con token,
    // se valida contra /auth/me; `attempt` permite reintentar sin recargar la página.
    if (!tokenStore.get()) return
    let cancelled = false
    apiFetch<Session>('/auth/me')
      .then((data) => {
        if (cancelled) return
        rememberUser(data.user.id)
        setSession(data)
        setStatus('authenticated')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        // Solo un 401 es "sesión inválida" (y el handler ya la cerró). Red caída o 500: el token
        // puede estar perfecto, así que no se cierra nada y se ofrece reintentar.
        if (err instanceof ApiError && err.status === 401) {
          expireSession()
          return
        }
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [attempt, expireSession])

  const retry = useCallback(() => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    if (!envResult.ok) {
      throw new Error('La configuración de entorno es inválida.')
    }
    const data = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { email, password, businessSlug: envResult.env.businessSlug },
      auth: false,
    })
    // Entra otro usuario: se borran los borradores del anterior. El mismo usuario los recupera.
    rememberUser(data.user.id)
    tokenStore.set(data.token)
    setSession({ user: data.user, business: data.business, role: data.role })
    setStatus('authenticated')
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ status, session, login, logout, retry }),
    [status, session, login, logout, retry],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
