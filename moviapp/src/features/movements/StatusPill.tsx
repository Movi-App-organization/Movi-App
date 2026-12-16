import type { RowStatus } from './rowStatus'
import { STATUS_TONE } from './rowStatus'

/** Las etiquetas largas pasan a dos líneas, sin salirse de la celda. */
export function StatusPill({ status }: { status: RowStatus }) {
  return (
    <span
      className={`inline-block max-w-[160px] rounded-[14px] px-2.5 py-1 text-caption font-semibold leading-[1.3] tabular-nums ${STATUS_TONE[status.tone]}`}
    >
      {status.label}
    </span>
  )
}
