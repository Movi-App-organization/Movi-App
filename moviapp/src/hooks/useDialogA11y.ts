import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
/** Primer control donde tiene sentido empezar a escribir o elegir. */
const FIELD = 'input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [role=radio][aria-checked=true]'

/** Dónde cae el foco al abrir: `auto` = [data-autofocus] → primer campo → el diálogo; `container` = el diálogo. */
export type InitialFocus = 'auto' | 'container'

// Diálogos abiertos, el último es el de arriba: solo ese atiende Esc y Tab.
const stack: HTMLElement[] = []

// Bloqueo del scroll del body con contador (varios diálogos abiertos a la vez).
let locks = 0
let saved: { overflow: string; paddingRight: string } | null = null
function lockScroll() {
  if (locks++ > 0) return
  const body = document.body
  saved = { overflow: body.style.overflow, paddingRight: body.style.paddingRight }
  const gap = window.innerWidth - document.documentElement.clientWidth
  body.style.overflow = 'hidden'
  if (gap > 0) body.style.paddingRight = `${gap}px`
}
function unlockScroll() {
  if (--locks > 0 || !saved) return
  document.body.style.overflow = saved.overflow
  document.body.style.paddingRight = saved.paddingRight
  saved = null
}

/**
 * Accesibilidad de modales y hojas: foco inicial dentro, foco atrapado con Tab, Escape cierra,
 * el scroll del body queda bloqueado y al cerrar el foco vuelve al elemento que lo abrió.
 * `onClose` puede cambiar en cada render sin reiniciar nada.
 */
export function useDialogA11y(ref: RefObject<HTMLElement | null>, onClose: () => void, initialFocus: InitialFocus = 'auto') {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = root.matches('[role=dialog]') ? root : root.querySelector<HTMLElement>('[role=dialog]')
    const items = () => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.dataset.scrim === undefined)

    stack.push(root)
    lockScroll()

    // Foco inicial. Los diálogos llevan tabIndex={-1}, así que enfocar el contenedor es válido.
    const target =
      initialFocus === 'container'
        ? dialog
        : (dialog?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog?.querySelector<HTMLElement>(FIELD) ?? dialog)
    ;(target ?? items()[0])?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== root) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        latest.current()
        return
      }
      if (e.key !== 'Tab') return
      const list = items()
      if (list.length === 0) return
      const first = list[0]
      const last = list[list.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === dialog || !root.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      const i = stack.lastIndexOf(root)
      if (i >= 0) stack.splice(i, 1)
      unlockScroll()
      opener?.focus()
    }
  }, [ref, initialFocus])
}
