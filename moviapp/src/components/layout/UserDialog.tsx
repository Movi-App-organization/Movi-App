import { LogOut, X } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { DialogShell } from '../ui/DialogShell'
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
      <DialogShell variant="mobile-sheet" labelledBy="user-dialog-name" closeLabel="Cerrar menú de usuario" onClose={onClose} gap="gap-0" initialFocus="container">
        {header}
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-1 flex min-h-14 items-center gap-3.5 px-1 text-left text-body font-semibold text-danger-700"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger-50">
            <LogOut className="h-5 w-5" aria-hidden />
          </span>
          Cerrar sesión
        </button>
      </DialogShell>
    )
  }

  return (
    <DialogShell variant="corner" labelledBy="user-dialog-name" closeLabel="Cerrar menú de usuario" onClose={onClose} gap="gap-3.5" initialFocus="container">
      {header}
      <button
        type="button"
        onClick={() => void logout()}
        className="flex h-11 items-center justify-center gap-2 rounded-control border border-danger-200 bg-danger-50 text-body-sm font-semibold text-danger-700 transition-colors hover:bg-danger-100"
      >
        <LogOut className="h-[18px] w-[18px]" aria-hidden />
        Cerrar sesión
      </button>
    </DialogShell>
  )
}
