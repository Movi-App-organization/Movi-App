import { useSyncExternalStore } from 'react'

/** Suscripción a un media query (para elegir entre dos versiones de un control sin duplicar inputs). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', notify)
      return () => mql.removeEventListener('change', notify)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** md de Tailwind. */
export const useIsDesktop = () => useMediaQuery('(min-width: 768px)')
