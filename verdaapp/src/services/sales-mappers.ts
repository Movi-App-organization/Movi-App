import { computeTotals, discountAmount, lineGross, lineName } from '../features/sales/new/saleMath'
import type { CreateSalePayload, SaleReceipt } from '../types/sales'
import { getPendingLabel } from '../utils/sales'
import { parseApiMoney } from '../utils/money'

export type SaleBody = {
  items: { variantId: number; quantity: number; discount?: number; isBackorder?: boolean }[]
  discount?: number
  expectedTotal: number
  delivered: boolean
  customerName: string
  customerPhone: string
  payments: { method: string; amount: number }[]
}

/**
 * Pedido de la pantalla → body de POST /sales. La API solo conoce montos en pesos:
 *  - descuento de línea: sobre el total de la línea (precio × cantidad), no por unidad;
 *  - descuento general: sobre subtotal − descuentos de línea;
 *  - `expectedTotal`: el total que ve la persona. Si el precio cambió, la API responde 409 TOTAL_CHANGED.
 * Todos salen de `saleMath`, la misma cuenta que muestra la pantalla.
 */
export function buildSaleBody(p: CreateSalePayload): SaleBody {
  const totals = computeTotals(p.lines, p.general)
  return {
    items: p.lines.map((l) => {
      const discount = discountAmount(lineGross(l), l.discount)
      return {
        variantId: Number(l.variantId),
        quantity: l.quantity,
        ...(discount > 0 ? { discount } : {}),
        ...(l.isBackorder ? { isBackorder: true } : {}),
      }
    }),
    ...(totals.generalDiscount > 0 ? { discount: totals.generalDiscount } : {}),
    expectedTotal: totals.total,
    delivered: p.deliveryStatus === 'delivered',
    customerName: p.customer.name,
    customerPhone: p.customer.phone,
    payments: p.payments.filter((x) => x.amount > 0).map((x) => ({ method: x.method, amount: x.amount })),
  }
}

type RawSale = {
  id: number
  number: string
  createdAt: string
  customerName: string
  items: { productName: string; values: { value: string }[]; quantity: number; lineTotal: string; isBackorder?: boolean }[]
  total: string
  paidAmount: string
  balance: string
  paymentStatus: 'paid' | 'partial' | 'pending'
  delivery: { status: 'delivered' | 'partial' | 'pending' }
}

/** Venta creada → datos de la pantalla "Venta confirmada" (todo sale de lo que guardó la API). */
export function mapSaleReceipt(raw: RawSale): SaleReceipt {
  return {
    result: { id: raw.id, number: raw.number, createdAt: raw.createdAt },
    customerName: raw.customerName,
    pendingLabel: getPendingLabel({
      paymentStatus: raw.paymentStatus,
      deliveryStatus: raw.delivery.status,
      balance: parseApiMoney(raw.balance),
      isBackorder: raw.delivery.status === 'pending' && raw.items.every((i) => i.isBackorder),
    }),
    lines: raw.items.map((i) => ({
      name: lineName({ productName: i.productName, label: i.values.map((v) => v.value).join(' · ') }),
      quantity: i.quantity,
      total: parseApiMoney(i.lineTotal),
      isBackorder: i.isBackorder ?? false,
    })),
    paid: parseApiMoney(raw.paidAmount),
    total: parseApiMoney(raw.total),
  }
}
