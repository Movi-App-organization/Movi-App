import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'

/** El número "rueda" hasta su nuevo valor (300 ms, ease-out). Con reduced motion cambia directo. */
export function useAnimatedNumber(target: number, ms = 300) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [shown, setShown] = useState(target)
  const current = useRef(target)

  useEffect(() => {
    if (reduced) {
      current.current = target
      return
    }
    const from = current.current
    if (from === target) return
    const t0 = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms)
      current.current = Math.round(from + (target - from) * (1 - (1 - p) ** 3))
      setShown(current.current)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, reduced, ms])

  return reduced ? target : shown
}
