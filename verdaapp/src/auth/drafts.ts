import { envResult } from '../config/env'

const slug = envResult.ok ? envResult.env.businessSlug : 'app'

export type DraftScreen = 'ingreso' | 'egreso' | 'venta'

const DRAFT_PREFIX = `movi:${slug}:draft:`
const LAST_USER_KEY = `movi:${slug}:last-user`

/** Los borradores son por usuario: otro usuario en el mismo navegador nunca ve los de este. */
export const draftKey = (userId: number | string, screen: DraftScreen) => `${DRAFT_PREFIX}${userId}:${screen}`

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

function session(): Store | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** Borra TODOS los borradores del negocio (de cualquier usuario). */
export function clearAllDrafts(store: Store | null = session()) {
  if (!store) return
  const keys: string[] = []
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i)
    if (k && k.startsWith(DRAFT_PREFIX)) keys.push(k)
  }
  keys.forEach((k) => store.removeItem(k))
}

/** Borra los borradores de todos los usuarios menos el indicado. */
export function clearDraftsExcept(userId: number | string, store: Store | null = session()) {
  if (!store) return
  const keep = `${DRAFT_PREFIX}${userId}:`
  const keys: string[] = []
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i)
    if (k && k.startsWith(DRAFT_PREFIX) && !k.startsWith(keep)) keys.push(k)
  }
  keys.forEach((k) => store.removeItem(k))
}

/**
 * Al iniciar sesión: si entra un usuario distinto del último que usó este navegador, se borran los
 * borradores que quedaron. Con el mismo usuario (por ejemplo, tras vencerse la sesión) se conservan.
 */
export function rememberUser(userId: number | string, store: Store | null = session()) {
  if (!store) return
  const last = store.getItem(LAST_USER_KEY)
  if (last !== null && last !== String(userId)) clearAllDrafts(store)
  else clearDraftsExcept(userId, store)
  store.setItem(LAST_USER_KEY, String(userId))
}

/** Cierre de sesión manual: no queda nada del usuario. */
export function forgetUser(store: Store | null = session()) {
  if (!store) return
  clearAllDrafts(store)
  store.removeItem(LAST_USER_KEY)
}
