import { useRef } from 'react'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { Button } from './Button'

/** Confirmación modal (centrada en desktop, hoja inferior en mobile). Escape = "quedarse". */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  confirmVariant = 'danger',
  pending = false,
  onConfirm,
  onCancel,
}: {
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  /** Color del botón principal (rojo por defecto; verde para acciones que no destruyen nada). */
  confirmVariant?: 'danger' | 'confirm'
  /** Mientras la acción está en curso: sin doble envío. */
  pending?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogA11y(ref, onCancel)
  return (
    <div ref={ref} className="fixed inset-0 z-50 flex flex-col justify-end md:items-center md:justify-center">
      <button
        type="button"
        data-scrim
        tabIndex={-1}
        aria-label={cancelLabel}
        onClick={onCancel}
        className="scrim-in absolute inset-0 bg-ink-900/40"
      />
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby="confirm-title"
        aria-describedby="confirm-desc"
        className="sheet-in md:pop-in relative flex w-full flex-col gap-3 rounded-t-[22px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-2.5 outline-none md:max-w-sm md:rounded-2xl md:p-6 md:shadow-sh-3"
      >
        <span className="mb-1 h-[5px] w-10 self-center rounded-pill bg-ink-300 md:hidden" aria-hidden />
        <p id="confirm-title" className="text-h2 text-text">
          {title}
        </p>
        <p id="confirm-desc" className="text-body-sm text-ink-600">
          {description}
        </p>
        <div className="mt-2 flex flex-col gap-2 md:flex-row-reverse">
          <Button variant={confirmVariant} size="lg" className="md:h-10" loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
          <Button variant="secondary" size="lg" className="md:h-10" disabled={pending} onClick={onCancel}>
            {cancelLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
