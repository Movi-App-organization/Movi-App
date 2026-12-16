import { useRef } from 'react'
import type { ReactNode } from 'react'
import { useDialogA11y } from '../../hooks/useDialogA11y'

/** Modal centrado en desktop y hoja inferior en mobile. Escape o tocar afuera = cerrar. */
export function DialogShell({
  labelledBy,
  closeLabel,
  onClose,
  children,
}: {
  labelledBy: string
  closeLabel: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogA11y(ref, onClose)
  return (
    <div ref={ref} className="fixed inset-0 z-50 flex flex-col justify-end md:items-center md:justify-center">
      <button type="button" data-scrim tabIndex={-1} aria-label={closeLabel} onClick={onClose} className="scrim-in absolute inset-0 bg-ink-900/40" />
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={labelledBy}
        className="sheet-in md:pop-in relative flex max-h-[92dvh] w-full flex-col gap-3.5 overflow-y-auto rounded-t-[22px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-2.5 outline-none md:max-w-[460px] md:gap-4 md:rounded-2xl md:p-6 md:shadow-sh-3"
      >
        <span className="h-[5px] w-10 self-center rounded-pill bg-ink-300 md:hidden" aria-hidden />
        {children}
      </div>
    </div>
  )
}
