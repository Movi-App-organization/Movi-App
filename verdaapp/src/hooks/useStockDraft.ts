import { useCallback, useEffect, useRef, useState } from 'react'
import { draftKey } from '../auth/drafts'
import { useAuth } from '../auth/useAuth'

/**
 * Borrador en sessionStorage por pantalla: sobrevive a recargar y a ir a crear un producto y
 * volver. `discard` lo borra (confirmar con éxito o cancelar) y corta la persistencia.
 */
export function useStockDraft<T>(
  screen: 'ingreso' | 'egreso' | 'venta',
  initial: T,
  parse: (raw: unknown) => T | null,
  isEmpty: (v: T) => boolean,
) {
  const { session } = useAuth()
  const key = draftKey(session?.user.id ?? 'anon', screen)
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key)
      return (raw ? parse(JSON.parse(raw)) : null) ?? initial
    } catch {
      return initial
    }
  })
  const persist = useRef(true)

  useEffect(() => {
    if (!persist.current) return
    try {
      if (isEmpty(value)) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* sin storage: el borrador solo vive en memoria */
    }
  }, [key, value, isEmpty])

  const discard = useCallback(() => {
    persist.current = false
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* nada que borrar */
    }
  }, [key])

  return [value, setValue, discard] as const
}
