import { formatMoney } from '../../utils/format'

/** Lo cobrado o pagado en el período, con signo: un reintegro va en rojo. */
export function PeriodAmount({ value }: { value: number }) {
  return value < 0 ? <span className="text-danger-700">−{formatMoney(-value)}</span> : <span>{formatMoney(value)}</span>
}
