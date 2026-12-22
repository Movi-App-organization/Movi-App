import { createContext } from 'react'

export type ToastKind = 'success' | 'error' | 'info'

export type ToastOptions = {
  /** Botón de texto dentro del toast (p. ej. "Ver"). Con acción el toast dura 6 s en vez de 4. */
  action?: { label: string; onClick: () => void }
}

export type ToastContextValue = {
  show: (message: string, kind?: ToastKind, options?: ToastOptions) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)
