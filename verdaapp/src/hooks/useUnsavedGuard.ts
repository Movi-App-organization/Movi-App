import { useEffect } from 'react'
import { useBlocker } from 'react-router'

/**
 * Pide confirmación al salir con cambios sin guardar: navegación interna (links, Atrás)
 * mediante el blocker del router y cierre/recarga de la pestaña con beforeunload.
 */
export function useUnsavedGuard(dirty: boolean, allowTo?: (pathname: string) => boolean) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname && !allowTo?.(nextLocation.pathname),
  )

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  return {
    blocked: blocker.state === 'blocked',
    stay: () => blocker.state === 'blocked' && blocker.reset(),
    leave: () => blocker.state === 'blocked' && blocker.proceed(),
  }
}
