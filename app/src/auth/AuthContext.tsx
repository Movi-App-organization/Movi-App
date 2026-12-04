import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { envResult } from '../config/env'
import { apiFetch, setUnauthorizedHandler } from '../lib/api'
import type { LoginResponse, Session } from './types'

const businessSlug = envResult.ok ? envResult.env.businessSlug : 'app'
const TOKEN_KEY = `movi:${businessSlug}:token`

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

type AuthContextValue = {
  status: AuthStatus
  session: Session | null
  token: string | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY))
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>(token ? 'loading' : 'unauthenticated')

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    setToken(null)
    setSession(null)
    setStatus('unauthenticated')
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(logout)
    return () => setUnauthorizedHandler(null)
  }, [logout])

  useEffect(() => {
    if (!token) {
      setStatus('unauthenticated')
      return
    }
    let cancelled = false
    apiFetch<Session>('/auth/me', { token })
      .then((data) => {
        if (cancelled) return
        setSession(data)
        setStatus('authenticated')
      })
      .catch(() => {
        if (cancelled) return
        logout()
      })
    return () => {
      cancelled = true
    }
    // Solo se re-ejecuta cuando cambia el token (login/logout); /auth/me no debe repetirse
    // en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const login = useCallback(async (email: string, password: string) => {
    if (!envResult.ok) {
      throw new Error('La configuración de entorno es inválida.')
    }
    const data = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { email, password, businessSlug: envResult.env.businessSlug },
    })
    localStorage.setItem(TOKEN_KEY, data.token)
    setSession({ user: data.user, business: data.business, role: data.role })
    setToken(data.token)
    setStatus('authenticated')
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ status, session, token, login, logout }),
    [status, session, token, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
