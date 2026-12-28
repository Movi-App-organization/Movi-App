import { Undo2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import type { VoidedMovement } from '../../types/trash'
import { formatDateTimeMendoza } from '../../utils/dateRange'
import { formatMoney } from '../../utils/format'
import { formatMovementAmount } from '../../utils/movements'
import { TypeBadge } from '../movements/TypeBadge'

/** Tarjeta de un movimiento anulado: fila en desktop, tarjeta en columna en mobile. */
export function VoidedCard({ item: m, leaving, onRestore }: { item: VoidedMovement; leaving: boolean; onRestore: () => void }) {
  // Edición y alta no tienen importe: no se muestra nada (el Historial sí muestra "—" en su columna).
  const amount = m.amount === null && m.units === null ? null : formatMovementAmount(m, formatMoney)
  return (
    <article
      aria-hidden={leaving || undefined}
      className={`item-in flex flex-col gap-3.5 rounded-card border border-border bg-surface p-3.5 shadow-sh-1 md:flex-row md:flex-wrap md:items-center md:gap-4 md:px-[18px] md:py-4 ${leaving ? 'leave-out' : ''}`}
    >
      {/* En mobile: tipo · ID tachado · importe. En desktop los hijos pasan a la fila. */}
      <div className="flex items-center gap-2 md:contents">
        <TypeBadge type={m.type} productActive={m.productActive} />
        <span className="font-mono text-[11.5px] text-text-muted line-through md:hidden">{m.ref}</span>
        <span className="flex-1 md:hidden" />
        {amount && <span className="text-body-sm font-bold tabular-nums md:hidden">{amount}</span>}
      </div>

      <div className="flex min-w-0 flex-col gap-[3px] leading-[1.4] md:flex-[1_1_260px]">
        <p className="text-[14.5px] font-semibold text-text md:text-body">
          <span className="hidden font-mono text-body-sm text-text-muted line-through md:inline">{m.ref}</span>
          <span className="hidden md:inline"> · </span>
          {m.detail}
        </p>
        <p className="text-[12.5px] text-text-muted tabular-nums md:text-[13px]">
          Original: {formatDateTimeMendoza(m.createdAt)} · {m.userName}
          {amount && <span className="hidden md:inline"> · {amount}</span>}
        </p>
      </div>

      <div className="min-w-0 rounded-control bg-warning-50 px-3 py-2.5 md:flex-[1_1_260px]">
        <p className="text-[13px] leading-[1.4] text-warning-800">«{m.voidReason}»</p>
        <p className="mt-1 text-xs text-warning-700 tabular-nums md:mt-0.5 md:text-[12.5px]">
          Anuló {m.voidedBy} · {formatDateTimeMendoza(m.voidedAt)}
        </p>
      </div>

      <Button
        variant="secondary"
        className="h-[46px] w-full !text-primary-700 md:h-10 md:w-auto md:!text-text"
        icon={<Undo2 className="h-4 w-4" strokeWidth={2.2} aria-hidden />}
        disabled={leaving}
        onClick={onRestore}
      >
        Recuperar
      </Button>
    </article>
  )
}
