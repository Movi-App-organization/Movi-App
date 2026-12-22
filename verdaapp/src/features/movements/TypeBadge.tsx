import type { MovementType } from '../../types/dashboard'
import { getTypeMeta } from '../../utils/movements'

/** Badge de tipo con ícono (Historial y Detalle). */
export function TypeBadge({ type }: { type: MovementType }) {
  const meta = getTypeMeta(type)
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 text-caption font-semibold ${meta.tone}`}>
      <meta.icon className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
      {meta.label}
    </span>
  )
}
