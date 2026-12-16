import { Link, useNavigate } from 'react-router'
import type { HistoryMovement } from '../../types/movements'
import { formatMoney } from '../../utils/format'
import { formatTimeMendoza } from '../../utils/dateRange'
import type { DayGroup } from '../../utils/dateRange'
import { formatMovementAmount, getTypeMeta } from '../../utils/movements'
import { getRowStatus } from './rowStatus'
import { StatusPill } from './StatusPill'

const TH = 'whitespace-nowrap border-b border-border bg-ink-50 px-4 py-3 text-left text-caption font-semibold uppercase tracking-[0.04em] text-text-muted'

function Row({ m }: { m: HistoryMovement }) {
  const meta = getTypeMeta(m.type)
  const voided = m.status === 'voided'
  const strike = voided ? 'line-through' : ''
  const navigate = useNavigate()
  return (
    <tr
      onClick={() => navigate(`/movimientos/${m.id}`)}
      className={`row-link item-in cursor-pointer border-b border-ink-100 ${voided ? 'opacity-60' : ''}`}
    >
      <td className="px-4 py-[13px]">
        <span className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 text-caption font-semibold ${meta.tone}`}>
          <meta.icon className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
          {meta.label}
        </span>
      </td>
      <td className="px-4 py-[13px]">
        {/* La fila entera abre el detalle (onClick); el link da el foco y el teclado. */}
        <Link
          to={`/movimientos/${m.id}`}
          className={`font-mono text-[12.5px] font-semibold text-primary-700 hover:underline ${strike}`}
        >
          {m.ref}
        </Link>
      </td>
      <td className="px-4 py-[13px] text-body-sm text-ink-600 tabular-nums">{formatTimeMendoza(m.createdAt)}</td>
      <td className="whitespace-nowrap px-4 py-[13px] text-body-sm text-ink-700">{m.userName}</td>
      <td className="max-w-[300px] truncate px-4 py-[13px] text-body-sm text-ink-600">{m.detail}</td>
      <td className={`whitespace-nowrap px-4 py-[13px] text-right text-body-sm font-semibold tabular-nums ${strike}`}>
        {formatMovementAmount(m, formatMoney)}
      </td>
      <td className="w-[170px] px-4 py-[13px]">
        <StatusPill status={getRowStatus(m)} />
      </td>
    </tr>
  )
}

export function MovementsTable({ groups }: { groups: DayGroup<HistoryMovement>[] }) {
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[960px] border-collapse">
        <thead>
          <tr>
            <th className={TH}>Tipo</th>
            <th className={TH}>Número</th>
            <th className={TH}>Hora</th>
            <th className={TH}>Usuario</th>
            <th className={TH}>Detalle</th>
            <th className={`${TH} text-right`}>Importe / u.</th>
            <th className={TH}>Estado</th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key}>
            <tr>
              <th colSpan={7} scope="colgroup" className="bg-app px-4 py-2 text-left text-caption font-bold uppercase tracking-[0.05em] text-ink-600">
                {g.label}
              </th>
            </tr>
            {g.items.map((m) => (
              <Row key={m.id} m={m} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}
