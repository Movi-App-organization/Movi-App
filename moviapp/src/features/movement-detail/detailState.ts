import type { InactiveProduct } from '../../lib/apiErrors'
import type { EntityRef, MovementDetail, SaleMovement } from '../../types/movement-detail'
import { getPendingLabel } from '../../utils/sales'

export type BlockKind = 'returns' | 'exchange' | 'productInUse' | 'notLatestEdit' | 'productInactive'
/** `message`: el motivo que informó la API (alta de producto en uso, edición que no es la última). */
export type VoidBlock = { kind: BlockKind; refs: EntityRef[]; message?: string; products?: InactiveProduct[] }

/** Anular está bloqueado: la venta tiene devoluciones activas o es el reemplazo de un cambio. */
export function getVoidBlock(d: MovementDetail): VoidBlock | null {
  if (d.type !== 'sale') return null
  if (d.originReturn) return { kind: 'exchange', refs: [d.originReturn] }
  if (d.activeReturns.length > 0) return { kind: 'returns', refs: d.activeReturns }
  return null
}

export type DetailStatus = { label: string; tone: 'active' | 'pending' | 'voided' }

export function getDetailStatus(d: MovementDetail): DetailStatus {
  if (d.status === 'voided') return { label: 'Anulado', tone: 'voided' }
  if (d.type === 'sale') {
    const pending = getPendingLabel({ paymentStatus: d.paymentStatus, deliveryStatus: d.deliveryStatus, balance: d.balance, isBackorder: d.isBackorder })
    return pending ? { label: pending, tone: 'pending' } : { label: 'Pagada y entregada', tone: 'active' }
  }
  return { label: 'Activo', tone: 'active' }
}

export const isSale = (d: MovementDetail): d is SaleMovement => d.type === 'sale'

export type DetailPermissions = {
  canCharge: boolean
  canDeliver: boolean
  canVoid: boolean
  /** Vendedor: ve el aviso del candado. */
  locked: boolean
  block: VoidBlock | null
}

export function getPermissions(d: MovementDetail, isAdmin: boolean, conflict: VoidBlock | null): DetailPermissions {
  const active = d.status === 'active'
  const block = getVoidBlock(d) ?? conflict
  const sale = isSale(d)
  return {
    canCharge: active && sale && d.balance > 0,
    canDeliver: active && sale && d.deliveryStatus !== 'delivered',
    canVoid: active && isAdmin && !block,
    locked: active && !isAdmin,
    block: active && isAdmin ? block : null,
  }
}
