import { LogOut, X } from 'lucide-react'
import { useRef } from 'react'
import { useAuth } from '../../auth/useAuth'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { roleLabel } from './userInfo'
import { UserAvatar } from './UserAvatar'

/**
 * Menú de usuario: modal anclado abajo a la izquierda (desktop) u hoja inferior (mobile).
 * Nombre, rol y negocio salen del usuario logueado.
 */
export function UserDialog({
  variant,
  onClose,
}: {
  variant: 'modal' | 'sheet'
  onClose: () => void
}) {
  const { session, logout } = useAuth()

  const ref = useRef<HTMLDivElement>(null)
  useDialogA11y(ref, onClose)

  if (!session) return null

  const header = (
    <div className="flex items-center gap-3 border-b border-ink-100 pb-3.5">
      <UserAvatar size={44} />
      <div className="min-w-0 flex-1">
        <p id="user-dialog-name" className="truncate text-body font-bold text-text">
          {session.user.name}
        </p>
        <p className="truncate text-body-sm text-text-muted">
          {roleLabel(session.role)} · {session.business.name}
        </p>
      </div>
      {variant === 'modal' && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-text-muted hover:bg-ink-50"
        >
          <X className="h-[18px] w-[18px]" aria-hidden />
        </button>
      )}
    </div>
  )

  if (variant === 'sheet') {
    return (
      <div ref={ref} className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
        <button
          type="button"
          data-scrim
          tabIndex={-1}
          aria-label="Cerrar menú de usuario"
          onClick={onClose}
          className="scrim-in flex-1 bg-ink-900/40"
        />
        <div
          role="dialog"
          aria-modal="true"
        tabIndex={-1}
          aria-labelledby="user-dialog-name"
          className="sheet-in outline-none flex flex-col rounded-t-[22px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-2.5"
        >
          <span className="mb-2.5 h-[5px] w-10 self-center rounded-pill bg-ink-300" aria-hidden />
          {header}
          <button
            type="button"
            onClick={logout}
            className="mt-1 flex min-h-14 items-center gap-3.5 px-1 text-left text-body font-semibold text-danger-700"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger-50">
              <LogOut className="h-5 w-5" aria-hidden />
            </span>
            Cerrar sesión
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="scrim-in fixed inset-0 z-50 bg-ink-900/40" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby="user-dialog-name"
        className="pop-in outline-none fixed bottom-4 left-4 z-[51] flex w-[300px] flex-col gap-3.5 rounded-2xl bg-surface p-5 shadow-sh-3"
      >
        {header}
        <button
          type="button"
          onClick={logout}
          className="flex h-11 items-center justify-center gap-2 rounded-control border border-danger-200 bg-danger-50 text-body-sm font-semibold text-danger-700 transition-colors hover:bg-danger-100"
        >
          <LogOut className="h-[18px] w-[18px]" aria-hidden />
          Cerrar sesión
        </button>
      </div>
    </>
  )
}
