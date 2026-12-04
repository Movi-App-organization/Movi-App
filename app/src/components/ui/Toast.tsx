import { CheckCircle2, X, XCircle } from 'lucide-react'
import { createContext, useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

type ToastKind = 'success' | 'error' | 'info'

type ToastItem = {
  id: number
  kind: ToastKind
  message: string
}

type ToastContextValue = {
  show: (message: string, kind?: ToastKind) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

const iconByKind: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 className="h-5 w-5 text-success-500" aria-hidden />,
  error: <XCircle className="h-5 w-5 text-danger-500" aria-hidden />,
  info: null,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id))
  }, [])

  const show = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      const id = Date.now() + Math.random()
      setToasts((current) => [...current, { id, kind, message }])
      setTimeout(() => dismiss(id), 4000)
    },
    [dismiss],
  )

  const value = useMemo<ToastContextValue>(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-4 sm:top-4 sm:items-end sm:bottom-auto">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="flex w-[min(90vw,24rem)] items-center gap-2 rounded-control border border-border bg-ink-900 px-4 py-3 text-body-sm text-white shadow-sh-2"
          >
            {iconByKind[toast.kind]}
            <span className="flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="text-white/70 hover:text-white"
              aria-label="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
