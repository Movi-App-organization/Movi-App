import { useId } from 'react'
import { Button } from './Button'
import { DialogShell } from './DialogShell'

/**
 * Confirmación modal (centrada en desktop, hoja inferior en mobile). Escape = "quedarse".
 * Foco inicial: la acción principal si no destruye nada (`confirm`); el diálogo si es destructiva (`danger`).
 */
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
  /** Mientras la acción está en curso: sin doble envío y sin cierre con Esc ni al tocar afuera. */
  pending?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const uid = useId()
  return (
    <DialogShell
      labelledBy={`${uid}-t`}
      describedBy={`${uid}-d`}
      closeLabel={cancelLabel}
      onClose={onCancel}
      busy={pending}
      width="sm"
      gap="gap-3"
      initialFocus={confirmVariant === 'danger' ? 'container' : 'auto'}
    >
      <p id={`${uid}-t`} className="text-h2 text-text">
        {title}
      </p>
      <p id={`${uid}-d`} className="text-body-sm text-ink-600">
        {description}
      </p>
      <div className="mt-2 flex flex-col gap-2 md:flex-row-reverse">
        <Button variant={confirmVariant} size="lg" className="md:h-10" loading={pending} onClick={onConfirm} data-autofocus={confirmVariant === 'confirm' ? '' : undefined}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" size="lg" className="md:h-10" disabled={pending} onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </DialogShell>
  )
}
