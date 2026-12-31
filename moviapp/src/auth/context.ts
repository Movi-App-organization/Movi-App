import { createContext } from 'react'
import type { Session } from './types'

/** `error`: no se pudo verificar la sesión (red caída o 500). El token sigue guardado: se puede reintentar. */
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error'

export type AuthContextValue = {
  status: AuthStatus
  session: Session | null
  login: (email: string, password: string) => Promise<void>
  /** Cierre manual: borra la sesión, el caché y los borradores. */
  logout: () => Promise<void>
  /** Vuelve a verificar la sesión después de un error de red o del servidor. */
  retry: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
