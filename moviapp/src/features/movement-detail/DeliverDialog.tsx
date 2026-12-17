import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useToast } from '../../components/ui/useToast'
import { useMarkSaleDelivered } from '../../hooks/useMovementActions'
import { ApiError } from '../../lib/api'
import { getErrorMessage } from '../../lib/errorMessage'
import type { MovementDetail, SaleMovement } from '../../types/movement-detail'
import { formatMoney } from '../../utils/format'

export function DeliverDialog({
  detail,
  refetch,
  onClose,
}: {
  detail: SaleMovement
  refetch: () => Promise<MovementDetail | null>
  onClose: () => void
}) {
  const toast = useToast()
  const mutation = useMarkSaleDelivered(detail.id)

  const confirm = async () => {
    try {
      await mutation.mutateAsync()
      toast.show(`${detail.ref} marcada como entregada`, 'success')
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === 'ALREADY_DELIVERED') {
        await refetch()
        toast.show('Ya estaba marcada como entregada', 'info')
        onClose()
        return
      }
      toast.show(getErrorMessage(err, 'No se pudo marcar como entregada. Intentá de nuevo.'), 'error')
    }
  }

  const debt = detail.balance > 0 ? ` Todavía debe ${formatMoney(detail.balance)}.` : ''
  return (
    <ConfirmDialog
      title={`¿Marcar ${detail.ref} como entregada?`}
      description={`${detail.customerName} se lleva los productos. Queda registrado quién la entregó y cuándo.${debt}`}
      confirmLabel="Marcar entregada"
      cancelLabel="Volver"
      confirmVariant="confirm"
      pending={mutation.isPending}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
