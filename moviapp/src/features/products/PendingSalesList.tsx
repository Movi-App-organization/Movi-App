import { Link } from 'react-router'
import type { PendingDelivery } from '../../lib/apiErrors'

/** Las ventas sin entregar que impiden la baja, cada una con su link. */
export function PendingSalesList({ sales, newTab }: { sales: PendingDelivery[]; newTab?: boolean }) {
  if (sales.length === 0) return null
  return (
    <ul className="m-0 flex max-h-40 list-none flex-col gap-1 overflow-y-auto p-0 text-[13px]">
      {sales.map((s) => (
        <li key={String(s.saleId)}>
          <Link to={`/movimientos/${s.saleId}`} target={newTab ? '_blank' : undefined} className="font-semibold text-primary-700 hover:underline">
            <span className="font-mono">{s.ref}</span> · {s.customerName}
          </Link>
        </li>
      ))}
    </ul>
  )
}
