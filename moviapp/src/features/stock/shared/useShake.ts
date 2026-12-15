import { useEffect, useRef } from 'react'

/** Reinicia la sacudida cada vez que `trigger` cambia mientras `active` (sin remontar el elemento). */
export function useShake<T extends HTMLElement>(active: boolean, trigger: unknown) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !active) return
    el.classList.remove('shake')
    void el.offsetWidth
    el.classList.add('shake')
  }, [active, trigger])
  return ref
}
