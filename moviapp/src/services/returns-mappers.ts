import type { CreateReturnPayload, ReturnResult, SaleDetail, SaleSummary } from '../types/returns'
import type { DeliveryStatus, PaymentStatus } from '../types/sales'
import { parseApiMoney } from '../utils/money'

/** Único lugar que conoce el formato de la API para ventas y devoluciones (pantalla Devolución o cambio). */

type RawValue = { value: string }
type Money = string | number

export type RawSaleRow = {
  id: number
  number: string
  customerName: string
  createdAt: string
  units: number
  status: 'active' | 'voided'
  paymentStatus: PaymentStatus
  deliveryStatus: DeliveryStatus
  isBackorder?: boolean
  balance: Money
  total: Money
}

export type RawSaleDetail = Omit<RawSaleRow, 'units'> & {
  subtotal: Money
  items: {
    variantId: number
    code: string
    productName: string
    values: RawValue[]
    quantity: number
    unitPrice: Money
    lineTotal: Money
    returnedQuantity: number
  }[]
  delivery: { status: DeliveryStatus }
}

export type RawReturnResult = {
  id: number
  number: string
  createdAt: string
  exchangeSale: { id: number; number: string; total: Money; paidAmount: Money } | null
  credit: Money
  replacementNet: Money
  charged: Money
  refunded: Money
}

export function mapSaleRow(r: RawSaleRow): SaleSummary {
  return {
    id: r.id,
    number: r.number,
    customerName: r.customerName,
    createdAt: r.createdAt,
    units: r.units,
    status: r.status,
    paymentStatus: r.paymentStatus,
    deliveryStatus: r.deliveryStatus,
    ...(r.isBackorder ? { isBackorder: true } : {}),
    balance: parseApiMoney(r.balance),
    total: parseApiMoney(r.total),
  }
}

export function mapSaleDetail(r: RawSaleDetail): SaleDetail {
  return {
    id: r.id,
    number: r.number,
    customerName: r.customerName,
    createdAt: r.createdAt,
    units: r.items.reduce((sum, i) => sum + i.quantity, 0),
    status: r.status,
    paymentStatus: r.paymentStatus,
    deliveryStatus: r.delivery.status,
    balance: parseApiMoney(r.balance),
    total: parseApiMoney(r.total),
    subtotal: parseApiMoney(r.subtotal),
    lines: groupLines(r.items),
  }
}

// La API puede traer la misma variante en dos líneas (cambio partido por precio) y reparte lo devuelto
// entre ellas: acá se agrupan por variante, con una capa por línea, sin duplicar cantidades ni crédito.
function groupLines(items: RawSaleDetail['items']): SaleDetail['lines'] {
  const byVariant = new Map<number, SaleDetail['lines'][number]>()
  for (const i of items) {
    const layer = { quantity: i.quantity, unitPrice: parseApiMoney(i.unitPrice), lineTotal: parseApiMoney(i.lineTotal) }
    const line = byVariant.get(i.variantId)
    if (!line) {
      byVariant.set(i.variantId, {
        variantId: i.variantId,
        productName: i.productName,
        label: i.values.map((v) => v.value).join(' · '),
        code: i.code,
        quantity: i.quantity,
        returned: i.returnedQuantity,
        lineTotal: layer.lineTotal,
        layers: [layer],
      })
    } else {
      line.quantity += i.quantity
      line.returned += i.returnedQuantity
      line.lineTotal += layer.lineTotal
      line.layers.push(layer)
    }
  }
  return [...byVariant.values()]
}

export type ReturnBody = {
  items: { variantId: number; quantity: number; damaged: boolean }[]
  reason: string
  resolution: 'refund' | 'exchange'
  refundMethod?: string
  exchange?: {
    items: { variantId: number; quantity: number }[]
    payments: { method: string; amount: number }[]
    applyOriginalDiscount: boolean
  }
}

/** Pedido de la pantalla → body de POST /sales/:id/returns (la venta va en la ruta). */
export function buildReturnBody(p: CreateReturnPayload): ReturnBody {
  return {
    items: p.items.map((i) => ({ variantId: Number(i.variantId), quantity: i.quantity, damaged: i.damaged })),
    reason: p.reason,
    resolution: p.resolution,
    ...(p.refundMethod ? { refundMethod: p.refundMethod } : {}),
    ...(p.exchange
      ? {
          exchange: {
            items: p.exchange.items.map((i) => ({ variantId: Number(i.variantId), quantity: i.quantity })),
            payments: p.exchange.payments,
            applyOriginalDiscount: p.exchange.applyOriginalDiscount,
          },
        }
      : {}),
  }
}

/** Montos finales que calculó la API: mandan sobre la previsualización. */
export function mapReturnResult(r: RawReturnResult): ReturnResult {
  return {
    id: r.id,
    number: r.number,
    createdAt: r.createdAt,
    ...(r.exchangeSale ? { replacementSaleNumber: r.exchangeSale.number } : {}),
    credit: parseApiMoney(r.credit),
    replacementNet: parseApiMoney(r.replacementNet),
    charged: parseApiMoney(r.charged),
    refunded: parseApiMoney(r.refunded),
    ...(r.exchangeSale ? { collected: parseApiMoney(r.exchangeSale.paidAmount) } : {}),
  }
}
