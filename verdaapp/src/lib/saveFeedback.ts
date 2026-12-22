import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { NetworkError, TimeoutError } from './api'

/**
 * Un guardado que se cortó sin respuesta (red caída o timeout): el pedido pudo llegar al servidor y
 * guardarse. Nunca se reintenta solo ni se afirma que NO se guardó.
 */
export function isUnconfirmed(err: unknown): boolean {
  return (err instanceof NetworkError || err instanceof TimeoutError) && err.maybeSaved
}

/**
 * Después de un guardado sin confirmar: marca el caché como viejo y vuelve a pedir `fetcher()` para
 * poder comprobar si se guardó. Devuelve `null` si esa consulta también falla (no hay forma de saber).
 */
export async function refreshAfterUnconfirmed<T>(
  qc: QueryClient,
  invalidate: QueryKey[],
  fetcher: () => Promise<T>,
): Promise<T | null> {
  invalidate.forEach((queryKey) => void qc.invalidateQueries({ queryKey }))
  try {
    return await fetcher()
  } catch {
    return null
  }
}

type HistoryLike = { id: number | string; type: string; userId: number | string; reason: string | null }

/** Id más alto del historial (el último movimiento conocido). `null` si no hay movimientos. */
export function lastHistoryId(history: { id: number | string }[]): number | null {
  const ids = history.map((h) => Number(h.id)).filter(Number.isFinite)
  return ids.length > 0 ? Math.max(...ids) : null
}

/**
 * ¿Hay una edición del producto posterior a la última conocida, del mismo usuario y con el mismo
 * motivo? No se comparan valores: si hay una edición así, es la que se intentó guardar. El motivo se
 * compara sin espacios al principio ni al final, igual que lo guarda la API.
 */
export function findSavedEdit(
  history: HistoryLike[],
  attempt: { lastKnownId: number | null; userId: number | string; reason: string },
): boolean {
  const reason = attempt.reason.trim()
  return history.some(
    (h) =>
      h.type === 'product_edit' &&
      String(h.userId) === String(attempt.userId) &&
      (attempt.lastKnownId === null || Number(h.id) > attempt.lastKnownId) &&
      (h.reason ?? '').trim() === reason,
  )
}

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()

/** Tolerancia por si el reloj del dispositivo y el del servidor no coinciden. */
export const RECENT_CREATE_WINDOW_MS = 5 * 60_000

/**
 * Después de un alta sin confirmar: busca un producto con ese nombre creado hace poco (desde unos
 * minutos antes del intento). Devuelve su id, o `null` si no aparece o no se pudo consultar.
 */
export async function findRecentlyCreated(
  name: string,
  attemptedAt: number,
  deps: {
    search: (q: string) => Promise<{ id: number | string; name: string }[]>
    detail: (id: number | string) => Promise<{ createdAt: string } | null>
  },
): Promise<number | string | null> {
  try {
    const wanted = normalize(name)
    const hits = (await deps.search(name)).filter((p) => normalize(p.name) === wanted).slice(0, 5)
    const since = attemptedAt - RECENT_CREATE_WINDOW_MS
    for (const hit of hits) {
      const detail = await deps.detail(hit.id)
      if (detail && new Date(detail.createdAt).getTime() >= since) return hit.id
    }
    return null
  } catch {
    return null
  }
}
