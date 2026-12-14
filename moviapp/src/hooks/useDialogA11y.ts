import { useEffect } from 'react'
import type { RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Accesibilidad de modales y hojas: foco inicial dentro, foco atrapado con Tab,
 * Escape cierra y al cerrar el foco vuelve al elemento que lo abrió.
 */
export function useDialogA11y(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const items = () => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))

    // El foco inicial va al propio diálogo (no a un botón, que puede ser destructivo como
    // "Cerrar sesión"): el siguiente Tab llega al primer control. Los diálogos llevan tabIndex={-1}.
    const dialog = root.matches('[role=dialog]') ? root : root.querySelector<HTMLElement>('[role=dialog]')
    const initial = dialog ?? items().find((el) => el.dataset.scrim === undefined)
    initial?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        return
      }
      if (e.key !== 'Tab') return
      const list = items().filter((el) => el.dataset.scrim === undefined)
      if (list.length === 0) return
      const first = list[0]
      const last = list[list.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !root.contains(active))) {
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
      opener?.focus()
    }
  }, [ref, onClose])
}
