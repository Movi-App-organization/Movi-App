import type { MovementDetail } from '../../types/movement-detail'
import { RefLink } from './DetailPieces'
import { movementLink } from './content/shared'

/** "Sobre la venta V-XXXX · cliente" (devolución) o "Reemplazo de la devolución D-XXXX" (venta de cambio). */
export function RelatedLine({ detail, className = '' }: { detail: MovementDetail; className?: string }) {
  if (detail.type === 'return') {
    return (
      <p className={`text-body-sm text-ink-600 ${className}`}>
        Sobre la venta <RefLink to={movementLink(detail.sale.id)}>{detail.sale.ref}</RefLink> · {detail.sale.customerName}
      </p>
    )
  }
  if (detail.type === 'sale' && detail.originReturn) {
    return (
      <p className={`text-body-sm text-ink-600 ${className}`}>
        Reemplazo de la devolución <RefLink to={movementLink(detail.originReturn.id)}>{detail.originReturn.ref}</RefLink>
      </p>
    )
  }
  return null
}
