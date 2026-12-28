import { Activity } from 'lucide-react'
import { Link } from 'react-router'
import type { RecentMovement } from '../../types/dashboard'
import { formatMoney, formatTime } from '../../utils/format'
import { formatMovementAmount, getMovementView } from '../../utils/movements'
import { SectionCard } from './SectionCard'

export function RecentMovements({
  movements,
  isLoading,
  index = 3,
}: {
  movements: RecentMovement[] | null
  isLoading: boolean
  index?: number
}) {
  const state =
    isLoading ? 'loading' : !movements || movements.length === 0 ? 'empty' : 'data'

  return (
    <SectionCard
      id="movimientos-titulo"
      index={index}
      title="Movimientos recientes"
      linkTo="/movimientos"
      linkLabel="Ver historial"
      linkLabelShort="Historial"
      state={state}
      empty={{
        icon: Activity,
        title: 'No hay movimientos',
        description: 'Las ventas, compras y egresos que registres aparecen acá.',
      }}
    >
      {/* Desktop muestra 6, mobile 4 */}
      {movements?.slice(0, 6).map((m, i) => {
        const view = getMovementView(m.type, m.status, m.productActive)
        return (
          <Link
            key={m.id}
            to={`/movimientos/${m.id}`}
            className={`row-link items-center gap-3 border-t border-ink-100 px-3.5 py-2.5 first:border-t-0 md:gap-3.5 md:border-t-0 md:border-b md:px-5 md:py-[13px] md:last:border-b-0 ${
              i >= 4 ? 'hidden md:flex' : 'flex'
            }`}
          >
            <span className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-control md:h-9 md:w-9 ${view.tone}`}>
              <view.icon className="h-[17px] w-[17px] md:h-[18px] md:w-[18px]" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-body-sm font-semibold text-text">
                {view.title}{' '}
                <span className="font-mono text-[11.5px] font-medium text-text-muted md:text-[12.5px]">{m.ref}</span>
              </p>
              <p className="hidden truncate text-[13px] text-text-muted md:block">{m.detail}</p>
              <p className="text-[12.5px] text-text-muted tabular-nums md:hidden">{formatTime(m.createdAt)}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className={`text-body-sm font-bold tabular-nums ${m.status === 'voided' ? 'text-text-muted line-through' : 'text-text'}`}>
                {formatMovementAmount(m, formatMoney)}
              </p>
              <p className="hidden text-[12.5px] text-text-muted tabular-nums md:block">
                {formatTime(m.createdAt)} · {m.userName}
              </p>
            </div>
          </Link>
        )
      })}
    </SectionCard>
  )
}
