import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  CircleCheck,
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
  stock_in: { label: 'Compra', feminine: true, icon: ArrowDownToLine, tone: 'bg-success-50 text-success-700' },
  stock_out: { label: 'Egreso', feminine: false, icon: ArrowUpFromLine, tone: 'bg-danger-50 text-danger-700' },
  return: { label: 'Devolución', feminine: true, icon: RotateCcw, tone: 'bg-violet-50 text-violet-700' },
  product_create: { label: 'Alta de producto', feminine: true, icon: PackagePlus, tone: 'bg-cyan-50 text-cyan-700' },
  product_edit: { label: 'Edición', feminine: true, icon: Pencil, tone: 'bg-ink-100 text-ink-600' },
}

const VOIDED_TONE = 'bg-warning-50 text-warning-700'

/** Una edición puede ser una baja o una reactivación (`productActive` de la API). */
const DEACTIVATION: Meta = { label: 'Baja de producto', feminine: true, icon: Ban, tone: 'bg-ink-100 text-ink-600' }
const REACTIVATION: Meta = { label: 'Reactivación de producto', feminine: true, icon: CircleCheck, tone: 'bg-ink-100 text-ink-600' }

function metaOf(type: MovementType, productActive?: boolean | null): Meta {
  if (type === 'product_edit' && productActive === false) return DEACTIVATION
  if (type === 'product_edit' && productActive === true) return REACTIVATION
  return META[type]
}

export function getMovementView(type: MovementType, status: MovementStatus, productActive?: boolean | null) {
  const meta = metaOf(type, productActive)
  if (status === 'voided') {
    return {
      title: `${meta.label} ${meta.feminine ? 'anulada' : 'anulado'}`,
      icon: Ban,
      tone: VOIDED_TONE,
    }
  }
  return { title: meta.label, icon: meta.icon, tone: meta.tone }
}

/** Tipo de movimiento sin estado: etiqueta corta, ícono y color (badge del Historial). */
export function getTypeMeta(type: MovementType, productActive?: boolean | null) {
  const { label, icon, tone } = metaOf(type, productActive)
  return { label, icon, tone }
}

/** Monto, o unidades con signo según el tipo, o "—". */
export function formatMovementAmount(
  m: { type: MovementType; amount: number | null; units: number | null },
  formatMoney: (n: number) => string,
): string {
  if (m.type === 'return' && m.amount !== null) {
    // Diferencia con signo: 0 sin diferencia · >0 se cobró · <0 se reintegró.
    if (m.amount === 0) return 'Sin diferencia'
    return m.amount < 0 ? `−${formatMoney(-m.amount)}` : formatMoney(m.amount)
  }
  if (m.amount !== null) return formatMoney(m.amount)
  if (m.units !== null) {
    // Una edición suma o resta según el ajuste de stock; el resto, según el tipo.
    const sign = m.type === 'stock_in' ? '+' : m.type === 'stock_out' ? '−' : m.type === 'product_edit' ? (m.units > 0 ? '+' : '−') : ''
    return `${sign}${Math.abs(m.units)} u.`
  }
  return '—'
}
