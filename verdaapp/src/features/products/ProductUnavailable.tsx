import { Ban } from 'lucide-react'
import { ButtonLink } from '../../components/ui/Button'

/** Aviso de un producto dado de baja (o con el alta anulada): se puede ver, no se puede editar. */
export const UNAVAILABLE_MESSAGE = 'Este producto no está disponible'

export function ProductUnavailable({ backTo, backLabel }: { backTo?: string; backLabel?: string }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-[13.5px] font-medium text-warning-700"
    >
      <Ban className="h-[18px] w-[18px] flex-none" aria-hidden />
      <span className="flex-1">{UNAVAILABLE_MESSAGE}</span>
      {backTo && (
        <ButtonLink to={backTo} variant="secondary">
          {backLabel ?? 'Volver'}
        </ButtonLink>
      )}
    </div>
  )
}
