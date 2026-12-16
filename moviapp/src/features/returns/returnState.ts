import type { PaymentMethod, PaymentRow, SaleVariant } from '../../types/sales'
import type { SaleSummary } from '../../types/returns'
import type { ReplacementLine } from './returnMath'

export type ReturnState = {
  /** Venta elegida (se carga su detalle por id). */
  saleId: string | number | null
  /** Venta que no está saldada: se muestra el aviso y la lista sigue disponible. */
  notSettled: SaleSummary | null
  qty: Record<string, number>
  damaged: Record<string, boolean>
  resolution: 'exchange' | 'refund'
  replacement: ReplacementLine[]
  keepDiscount: boolean
  payments: PaymentRow[]
  refundMethod: PaymentMethod
}

export const INITIAL_RETURN: ReturnState = {
  saleId: null,
  notSettled: null,
  qty: {},
  damaged: {},
  resolution: 'exchange',
  replacement: [],
  keepDiscount: true,
  payments: [],
  refundMethod: 'cash',
}

export type ReturnAction =
  | { type: 'pickSale'; id: string | number }
  | { type: 'notSettled'; sale: SaleSummary }
  | { type: 'clearSale' }
  | { type: 'qty'; key: string; value: number }
  | { type: 'damaged'; key: string; value: boolean }
  | { type: 'resolution'; value: ReturnState['resolution'] }
  | { type: 'addReplacement'; variant: SaleVariant }
  | { type: 'replacementQty'; key: string; value: number }
  | { type: 'removeReplacement'; key: string }
  | { type: 'syncReplacementStock'; stock: Record<string, number> }
  | { type: 'keepDiscount'; value: boolean }
  | { type: 'payments'; rows: PaymentRow[] }
  | { type: 'refundMethod'; value: PaymentMethod }

export function returnReducer(s: ReturnState, a: ReturnAction): ReturnState {
  switch (a.type) {
    case 'pickSale':
      return { ...INITIAL_RETURN, saleId: a.id }
    case 'notSettled':
      return { ...INITIAL_RETURN, notSettled: a.sale }
    case 'clearSale':
      return INITIAL_RETURN
    case 'qty':
      return { ...s, qty: { ...s.qty, [a.key]: a.value } }
    case 'damaged':
      return { ...s, damaged: { ...s.damaged, [a.key]: a.value } }
    case 'resolution':
      return { ...s, resolution: a.value }
    case 'addReplacement': {
      const key = String(a.variant.variantId)
      const found = s.replacement.find((r) => String(r.variantId) === key)
      if (!found) return { ...s, replacement: [{ ...a.variant, quantity: 1 }, ...s.replacement] }
      return {
        ...s,
        replacement: s.replacement.map((r) =>
          r === found ? { ...r, stock: a.variant.stock, price: a.variant.price, quantity: Math.min(a.variant.stock, r.quantity + 1) } : r,
        ),
      }
    }
    case 'replacementQty':
      return { ...s, replacement: s.replacement.map((r) => (String(r.variantId) === a.key ? { ...r, quantity: Math.max(1, a.value) } : r)) }
    case 'removeReplacement':
      return { ...s, replacement: s.replacement.filter((r) => String(r.variantId) !== a.key) }
    case 'syncReplacementStock':
      return { ...s, replacement: s.replacement.map((r) => (String(r.variantId) in a.stock ? { ...r, stock: a.stock[String(r.variantId)] } : r)) }
    case 'keepDiscount':
      return { ...s, keepDiscount: a.value }
    case 'payments':
      return { ...s, payments: a.rows }
    case 'refundMethod':
      return { ...s, refundMethod: a.value }
  }
}
