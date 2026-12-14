import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  PackagePlus,
  Pencil,
  RotateCcw,
  ShoppingBag,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { MovementStatus, MovementType } from '../types/dashboard'

type Meta = { label: string; feminine: boolean; icon: LucideIcon; tone: string }

const META: Record<MovementType, Meta> = {
  sale: { label: 'Venta', feminine: true, icon: ShoppingBag, tone: 'bg-primary-50 text-primary-700' },
  stock_in: { label: 'Ingreso', feminine: false, icon: ArrowDownToLine, tone: 'bg-success-50 text-success-700' },
  stock_out: { label: 'Egreso', feminine: false, icon: ArrowUpFromLine, tone: 'bg-ink-100 text-ink-700' },
  return: { label: 'Devolución', feminine: true, icon: RotateCcw, tone: 'bg-violet-50 text-violet-700' },
  product_create: { label: 'Alta del producto', feminine: true, icon: PackagePlus, tone: 'bg-success-50 text-success-700' },
  product_edit: { label: 'Edición', feminine: true, icon: Pencil, tone: 'bg-ink-100 text-ink-600' },
}

const VOIDED_TONE = 'bg-warning-50 text-warning-700'

export function getMovementView(type: MovementType, status: MovementStatus) {
  const meta = META[type]
  if (status === 'voided') {
    return {
      title: `${meta.label} ${meta.feminine ? 'anulada' : 'anulado'}`,
      icon: Ban,
      tone: VOIDED_TONE,
    }
  }
  return { title: meta.label, icon: meta.icon, tone: meta.tone }
}

/** Monto, o unidades con signo según el tipo, o "—". */
export function formatMovementAmount(
  m: { type: MovementType; amount: number | null; units: number | null },
  formatMoney: (n: number) => string,
): string {
  if (m.amount !== null) return formatMoney(m.amount)
  if (m.units !== null) {
    const sign = m.type === 'stock_in' ? '+' : m.type === 'stock_out' ? '−' : ''
    return `${sign}${Math.abs(m.units)} u.`
  }
  return '—'
}
