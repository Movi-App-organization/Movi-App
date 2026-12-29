import { useRef } from 'react'
import type { ReactNode } from 'react'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import type { InitialFocus } from '../../hooks/useDialogA11y'

/**
 * - `dialog`: modal centrado en desktop y hoja inferior en mobile.
 * - `sheet`: hoja inferior en todos los tamaños.
 * - `mobile-sheet`: hoja inferior solo en mobile (en desktop no se muestra).
 * - `corner`: modal anclado abajo a la izquierda (menú de usuario en desktop).
 */
export type DialogVariant = 'dialog' | 'sheet' | 'mobile-sheet' | 'corner'

const ROOT: Record<DialogVariant, string> = {
  dialog: 'flex-col justify-end md:items-center md:justify-center',
  sheet: 'flex-col justify-end',
  'mobile-sheet': 'flex-col justify-end md:hidden',
  corner: 'items-end justify-start p-4',
}

const PANEL: Record<DialogVariant, string> = {
  dialog: 'sheet-in md:pop-in rounded-t-[22px] pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-2.5 px-5 md:rounded-2xl md:p-6 md:shadow-sh-3',
  sheet: 'sheet-in rounded-t-[22px] px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-2.5',
  'mobile-sheet': 'sheet-in rounded-t-[22px] px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-2.5',
  corner: 'pop-in rounded-2xl p-5 shadow-sh-3',
}

const WIDTH = { sm: 'md:max-w-sm', md: 'md:max-w-[460px]', lg: 'md:max-w-md', xl: 'md:max-w-[640px]' } as const

/**
 * Base única de modales y hojas. Esc y tocar afuera cierran, salvo con `busy` (acción en curso)
 * o `dismissable={false}` (confirmaciones que no tienen salida sin elegir).
 */
export function DialogShell({
  labelledBy,
  describedBy,
  closeLabel,
  onClose,
  busy = false,
  dismissable = true,
  variant = 'dialog',
  width = 'md',
  gap = 'gap-3.5 md:gap-4',
  initialFocus = 'auto',
  children,
}: {
  labelledBy: string
  describedBy?: string
  closeLabel: string
  onClose: () => void
  busy?: boolean
  dismissable?: boolean
  variant?: DialogVariant
  width?: keyof typeof WIDTH
  /** Separación entre bloques (clases de gap). */
  gap?: string
  initialFocus?: InitialFocus
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const canClose = dismissable && !busy
  const close = () => {
    if (canClose) onClose()
  }
  useDialogA11y(ref, close, initialFocus)
  return (
    <div ref={ref} className={`fixed inset-0 z-50 flex ${ROOT[variant]}`}>
      {dismissable ? (
        <button type="button" data-scrim tabIndex={-1} aria-label={closeLabel} onClick={close} className="scrim-in absolute inset-0 bg-ink-900/40" />
      ) : (
        <div className="scrim-in absolute inset-0 bg-ink-900/40" aria-hidden />
      )}
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-y-auto bg-surface outline-none ${variant === 'corner' ? 'md:w-[300px]' : WIDTH[width]} ${gap} ${PANEL[variant]}`}
      >
        {variant !== 'corner' && <span className={`h-[5px] w-10 self-center rounded-pill bg-ink-300 ${variant === 'sheet' ? '' : 'md:hidden'}`} aria-hidden />}
        {children}
      </div>
    </div>
  )
}
