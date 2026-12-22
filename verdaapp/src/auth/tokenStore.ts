import { envResult } from '../config/env'

/** Lo mínimo que se necesita de `localStorage` (así se puede probar con un storage falso). */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export type TokenStore = {
  get: () => string | null
  set: (token: string) => void
  clear: () => void
}

/** El token de la sesión vive en un único lugar: `apiFetch` y `AuthContext` leen y escriben acá. */
export function createTokenStore(key: string, storage: () => StorageLike | null): TokenStore {
  const safe = <T>(fn: (s: StorageLike) => T, fallback: T): T => {
    try {
      const s = storage()
      return s ? fn(s) : fallback
    } catch {
      return fallback
    }
  }
  return {
    get: () => safe((s) => s.getItem(key), null),
    set: (token) => safe((s) => s.setItem(key, token), undefined),
    clear: () => safe((s) => s.removeItem(key), undefined),
  }
}

const slug = envResult.ok ? envResult.env.businessSlug : 'app'

export const tokenStore = createTokenStore(`movi:${slug}:token`, () =>
  typeof localStorage === 'undefined' ? null : localStorage,
)
