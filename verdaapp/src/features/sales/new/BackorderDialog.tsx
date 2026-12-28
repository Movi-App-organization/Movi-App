import { useId } from 'react'
import { ROLES } from '../../../auth/types'
import { useAuth } from '../../../auth/useAuth'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { DialogShell } from '../../../components/ui/DialogShell'

const STOCK_RETURN_URL = '/ingreso?volver=venta'

/**
 * "¿Agregar por encargo?": no queda stock para lo que se pide. Al admin le ofrece además cargar la compra;
 * la venta queda guardada para seguir. El foco va al diálogo: un Enter del lector no la acepta solo.
 */
export function BackorderDialog({
  name,
  inStock,
  onConfirm,
  onCancel,
}: {
  name: string
  inStock: number
  onConfirm: () => void
  onCancel: () => void
}) {
  const uid = useId()
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  return (
    <DialogShell labelledBy={`${uid}-t`} describedBy={`${uid}-d`} closeLabel="Cancelar" onClose={onCancel} initialFocus="container">
      <p id={`${uid}-t`} className="text-h2 text-text">
        ¿Agregar por encargo?
      </p>
      <p className="text-body-sm font-semibold text-text">{name}</p>
      <div id={`${uid}-d`} className="flex flex-col gap-1.5">
        <p className="text-body-sm text-ink-600">
          {inStock > 0
            ? `Hay ${inStock} en stock. El resto (1) se agrega por encargo.`
            : 'No tiene stock disponible. Se agrega por encargo y queda pendiente de entrega.'}
        </p>
        <p className="text-[13px] text-text-muted">
          Si está en el local, primero hay que cargar la compra.{!isAdmin && ' Pedile a un administrador que la cargue.'}
        </p>
      </div>
      {isAdmin && (
        <ButtonLink to={STOCK_RETURN_URL} variant="secondary">
          Cargar compra y volver a la venta
        </ButtonLink>
      )}
      <div className="mt-1 flex flex-col gap-2 md:flex-row-reverse">
        <Button size="lg" className="md:h-10" onClick={onConfirm}>
          Agregar por encargo
        </Button>
        <Button variant="secondary" size="lg" className="md:h-10" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </DialogShell>
  )
}
