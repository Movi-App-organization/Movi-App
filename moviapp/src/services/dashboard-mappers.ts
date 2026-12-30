import type { Dashboard, DeliveryStatus, PaymentStatus, StockShortageItem, UnpaidPurchase } from '../types/dashboard'
import { parseApiMoney } from '../utils/money'

/** Único lugar que conoce el formato de GET /dashboard y de la lista de compras con deuda. */

export type RawDashboard = {
  period: { salesTotal: string; collected?: string; costsPaid?: string }
  current: {
    pendingCount: number
    pendingSales: {
      id: number
      ref: string
      customerName: string
      paymentStatus: PaymentStatus
      deliveryStatus: DeliveryStatus
      balance: string
      isBackorder?: boolean
      pendingItems?: { name: string; quantity: number }[]
      createdAt: string
    }[]
    purchaseDebt?: { total: string; count: number }
    stockValue?: string
    stockShortage?: { total: number; items: StockShortageItem[] }
  }
}

export type RawUnpaidRow = {
  id: number
  ref: string
  createdAt: string
  purchase: { supplierName: string | null; total: string; balance: string }
}

/** Montos a pesos enteros (falla si vienen centavos). Lo que la API no manda, no se inventa. */
export function mapDashboard({ period, current }: RawDashboard): Dashboard {
  return {
    period: {
      salesTotal: parseApiMoney(period.salesTotal),
      ...(period.collected !== undefined ? { collected: parseApiMoney(period.collected) } : {}),
      ...(period.costsPaid !== undefined ? { costsPaid: parseApiMoney(period.costsPaid) } : {}),
    },
    current: {
      pendingCount: current.pendingCount,
      pendingSales: current.pendingSales.map((s) => ({
        id: s.id,
        ref: s.ref,
        customerName: s.customerName,
        paymentStatus: s.paymentStatus,
        deliveryStatus: s.deliveryStatus,
        balance: parseApiMoney(s.balance),
        ...(s.isBackorder ? { isBackorder: true } : {}),
        ...(s.pendingItems?.length ? { pendingItems: s.pendingItems } : {}),
        createdAt: s.createdAt,
      })),
      ...(current.purchaseDebt
        ? { purchaseDebt: { total: parseApiMoney(current.purchaseDebt.total), count: current.purchaseDebt.count } }
        : {}),
      ...(current.stockValue !== undefined ? { stockValue: parseApiMoney(current.stockValue) } : {}),
      ...(current.stockShortage ? { stockShortage: current.stockShortage } : {}),
    },
  }
}

export function mapUnpaidPurchases(rows: RawUnpaidRow[]): UnpaidPurchase[] {
  return rows.map(({ id, ref, createdAt, purchase }) => ({
    id,
    ref,
    createdAt,
    supplierName: purchase.supplierName,
    total: parseApiMoney(purchase.total),
    balance: parseApiMoney(purchase.balance),
  }))
}
