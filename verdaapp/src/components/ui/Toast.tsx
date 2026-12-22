import { CheckCircle2, X, XCircle } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContext } from './toastContext'
import type { ToastContextValue, ToastKind, ToastOptions } from './toastContext'

type ToastItem = {
  id: number
  kind: ToastKind
  message: string
  action?: ToastOptions['action']
}

const iconByKind: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 className="h-5 w-5 text-success-500" aria-hidden />,
  error: <XCircle className="h-5 w-5 text-danger-500" aria-hidden />,
  info: null,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts((current) => current.filter((t) => t.id !== id))
  }, [])

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  const show = useCallback(
    (message: string, kind: ToastKind = 'info', options?: ToastOptions) => {
      const id = Date.now() + Math.random()
      setToasts((current) => [...current, { id, kind, message, action: options?.action }])
      timers.current.set(id, setTimeout(() => dismiss(id), options?.action ? 6000 : 4000))
    },
    [dismiss],
  )

  const value = useMemo<ToastContextValue>(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div role="region" aria-label="Notificaciones" className="fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 md:inset-x-auto md:bottom-auto md:right-4 md:top-4 md:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className="toast-in flex w-[min(90vw,24rem)] items-center gap-2 rounded-control border border-border bg-toast px-4 py-3 text-body-sm text-toast-text shadow-sh-2"
          >
            {iconByKind[toast.kind]}
            <span className="flex-1">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick()
                  dismiss(toast.id)
                }}
                className="text-body-sm font-semibold text-toast-link hover:underline"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="text-toast-text/70 hover:text-toast-text"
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
