import { useId } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { SuccessMark } from '../../features/products/form/SuccessMark'
import { Button } from './Button'
import { DialogShell } from './DialogShell'

const noop = () => {}

/**
 * Confirmación de una operación registrada (venta, devolución): no se cierra con Esc ni tocando
 * afuera, solo eligiendo una salida. El foco inicial queda en la acción principal.
 */
export function DoneModal({
  title,
  subtitle,
  badge,
  historyId,
  newLabel,
  onNew,
  children,
}: {
  title: string
  subtitle: ReactNode
  badge?: ReactNode
  /** Sin id no se muestra "Ver en historial". */
  historyId?: string | number
  newLabel: string
  onNew: () => void
  children: ReactNode
}) {
  const titleId = useId()
  return (
    <DialogShell labelledBy={titleId} closeLabel="Cerrar" onClose={noop} dismissable={false} width="lg" gap="gap-3">
      <div className="flex flex-col items-center gap-3 text-center">
        <SuccessMark size={64} />
        <div>
          <p id={titleId} className="text-h2 font-bold text-text">
            {title}
          </p>
          {subtitle}
        </div>
        {badge}
        <div className="flex w-full flex-col gap-1.5 rounded-xl bg-ink-50 p-3.5 text-left text-body-sm">{children}</div>
        <div className="mt-1 flex w-full flex-col gap-2 md:flex-row-reverse">
          <Button size="lg" className="md:h-10 md:flex-1" onClick={onNew} data-autofocus="">
            {newLabel}
          </Button>
          {historyId !== undefined && (
            <Link
              to={`/movimientos/${historyId}`}
              className="inline-flex h-12 items-center justify-center rounded-control border border-border bg-surface px-4 text-body font-medium text-text transition-colors duration-fast hover:bg-ink-50 md:h-10 md:flex-1"
            >
              Ver en historial
            </Link>
          )}
        </div>
      </div>
    </DialogShell>
  )
}
