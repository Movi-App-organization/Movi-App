import type { Role } from '../auth/types'
import type { DeliveryStatus, MovementStatus, MovementType, PaymentStatus, PendingItem } from '../types/dashboard'
import type {
  PurchaseView,
  CreatedVariantView,
  EntityRef,
  MovementDetail,
  ProductChangeView,
  ReturnedLineView,
  SaleLineView,
  SalePaymentView,
  TimelineEntry,
  VoidInfo,
} from '../types/movement-detail'
import type { HistoryMovement, MovementsPage, MovementUser } from '../types/movements'
import type { PaymentMethod } from '../types/sales'
import type { VoidedMovement, VoidedPage } from '../types/trash'
import { formatMoney } from '../utils/format'
import { parseApiMoney } from '../utils/money'

/* Formas reales de la API (movements, trash, users). Solo este archivo las conoce. */

type Money = string
type RawVoided = { at: string | null; by: { id: number; name: string } | null; reason: string | null }

export type RawMovementRow = {
  id: number
  ref: string
  type: MovementType
  productActive?: boolean | null
  status: MovementStatus
  detail: string
  amount: Money | null
  units: number
  userName: string
  createdAt: string
  customerName: string | null
  paymentStatus: PaymentStatus | null
  deliveryStatus: DeliveryStatus | null
  balance: Money | null
  isBackorder?: boolean
  pendingItems?: PendingItem[]
  voided?: RawVoided
  /** Solo compras, y solo para el admin. */
  purchase?: { balance: Money } | null
  periodAmount?: Money
}

type RawPurchase = {
  supplierName: string | null
  total: Money
  paidAmount: Money
  balance: Money
  concepts: {
    extraCostId: number | null
    concept: string | null
    amount: Money
    paidAmount: Money
    balance: Money
    paymentStatus: PaymentStatus
    payments: { id: number; method: PaymentMethod; amount: Money; user: { name: string }; createdAt: string; status: string }[]
  }[]
}

export type RawTrashRow = RawMovementRow & {
  voidReason: string | null
  voidedBy: string | null
  voidedAt: string | null
  stockDelta: { variantId: number; name: string; delta: number }[]
}

export type RawPage<T> = { items: T[]; page: number; limit: number; total: number; periodTotal?: Money }

const money = (value: Money | null): number | null => (value === null ? null : parseApiMoney(value))

/** Solo viaja cuando la edición fue una baja o una reactivación. */
const activeChange = (v?: boolean | null) => (typeof v === 'boolean' ? { productActive: v } : {})

const moneyOrNull = (v?: Money | null) => (v === undefined || v === null ? null : parseApiMoney(v))

/** Texto de la fila: en las ventas, el cliente primero. */
function rowDetail(raw: RawMovementRow): string {
  return raw.type === 'sale' && raw.customerName ? `${raw.customerName} · ${raw.detail}` : raw.detail
}

export function mapHistoryRow(raw: RawMovementRow): HistoryMovement {
  return {
    id: raw.id,
    ref: raw.ref,
    type: raw.type,
    ...activeChange(raw.productActive),
    status: raw.status,
    detail: rowDetail(raw),
    amount: money(raw.amount),
    // Una edición sin cambios de stock no muestra unidades.
    units: raw.type === 'product_edit' && raw.units === 0 ? null : raw.units,
    userName: raw.userName,
    createdAt: raw.createdAt,
    paymentStatus: raw.paymentStatus,
    deliveryStatus: raw.deliveryStatus,
    balance: money(raw.balance),
    ...(raw.isBackorder ? { isBackorder: true } : {}),
    ...(raw.pendingItems?.length ? { pendingItems: raw.pendingItems } : {}),
    purchaseBalance: moneyOrNull(raw.purchase?.balance),
    ...(raw.periodAmount !== undefined ? { periodAmount: parseApiMoney(raw.periodAmount) } : {}),
  }
}

export function mapMovementsPage(raw: RawPage<RawMovementRow>): MovementsPage {
  return {
    items: raw.items.map(mapHistoryRow),
    page: raw.page,
    total: raw.total,
    ...(raw.periodTotal !== undefined ? { periodTotal: parseApiMoney(raw.periodTotal) } : {}),
  }
}

export function mapVoidedRow(raw: RawTrashRow): VoidedMovement {
  return {
    id: raw.id,
    ref: raw.ref,
    type: raw.type,
    ...activeChange(raw.productActive),
    detail: rowDetail(raw),
    amount: money(raw.amount),
    units: raw.type === 'product_edit' && raw.units === 0 ? null : raw.units,
    createdAt: raw.createdAt,
    userName: raw.userName,
    voidReason: raw.voidReason ?? '',
    voidedBy: raw.voidedBy ?? '',
    voidedAt: raw.voidedAt ?? raw.createdAt,
    stockDelta: raw.stockDelta.map(({ name, delta }) => ({ name, delta })),
  }
}

export function mapVoidedPage(raw: RawPage<RawTrashRow>): VoidedPage {
  return { items: raw.items.map(mapVoidedRow), page: raw.page, total: raw.total }
}

export const mapUsers = (raw: { id: number; name: string }[]): MovementUser[] =>
  raw.map((u) => ({ id: String(u.id), name: u.name }))

/** ¿Hay otra página? Con el total que informa la API. */
export const hasMorePages = (page: number, limit: number, total: number) => page * limit < total

/** Descarta los ids que ya se cargaron (si alguien creó un movimiento entre dos páginas, las filas se corren). */
export function dedupeById<T extends { id: string | number }>(pages: T[][]): T[] {
  const seen = new Set<string | number>()
  const out: T[] = []
  for (const item of pages.flat()) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

/* ---------- Detalle ---------- */

type RawUser = { id: number; name: string; role?: Role | null }
type RawValue = { attributeId: number; value: string }
type RawItem = { variantId: number; code: string; productName: string; values: RawValue[]; quantity: number }

type RawEvent = {
  kind: TimelineEntry['kind']
  user: { id: number; name: string } | null
  at: string
  data: {
    reason?: string | null
    amount?: Money
    status?: string
    concept?: string | null
    items?: { name: string; values: RawValue[]; quantity: number }[]
  }
}

type RawSale = {
  customerName: string
  customerPhone: string | null
  items: (RawItem & {
    unitPrice: Money
    discount: Money
    lineTotal: Money
    id?: number
    isBackorder?: boolean
    isDelivered?: boolean
    stock?: number
  })[]
  subtotal: Money
  discount: Money
  total: Money
  balance: Money
  paymentStatus: PaymentStatus
  payments: { id: number; method: PaymentMethod; amount: Money; user: { name: string }; createdAt: string; status: string }[]
  delivery: { status: DeliveryStatus; at: string | null }
}

type RawReturn = {
  reason: string | null
  resolution: 'exchange' | 'refund'
  sale: { id: number; number: string; customerName: string | null }
  items: (RawItem & { unitCredit: Money; damaged: boolean })[]
  credit: Money
  refundAmount: Money
  difference: Money
  exchangeSale: { id: number; number: string; total: Money } | null
  replacementItems: (RawItem & { unitPrice: Money; total: Money })[]
  originalDiscount: Money
}

export type RawMovementDetail = {
  id: number
  ref: string
  type: MovementType
  productActive?: boolean | null
  status: MovementStatus
  reason: string | null
  createdAt: string
  user: RawUser
  voided?: RawVoided
  events: RawEvent[]
  items: RawItem[]
  // venta
  sale?: RawSale
  activeReturns?: EntityRef[]
  originReturn?: EntityRef | null
  // devolución
  return?: RawReturn
  // ingreso y egreso
  lines?: (Omit<RawItem, 'productName'> & {
    stockBefore: number | null
    stockAfter: number | null
    name: string
    // Solo ingreso, y solo para el admin.
    unitCost?: Money | null
    subtotalCost?: Money | null
    costBefore?: Money | null
    priceBefore?: Money | null
    priceAfter?: Money | null
    finalCost?: Money | null
    finalSubtotal?: Money | null
  })[]
  totalCost?: Money | null
  extraCosts?: { id: number; concept: string; amount: Money }[]
  extraPerUnit?: Money
  purchaseTotal?: Money | null
  purchase?: RawPurchase | null
  // producto
  product?: { id: number; name: string | null }
  category?: string | null
  attributes?: string
  variants?: { name: string | null; label: string; code: string; price: Money; initialStock: number }[]
  changes?: { field: string; variantLabel?: string; before: unknown; after: unknown }[]
}

const labelOf = (item: RawItem) => {
  const values = item.values.map((v) => v.value).join(' · ')
  return values ? `${item.productName} · ${values}` : item.productName
}

const CREATED_TITLE: Record<MovementType, string> = {
  sale: 'Venta registrada',
  return: 'Devolución registrada',
  stock_in: 'Compra registrada',
  stock_out: 'Egreso registrado',
  product_create: 'Producto creado',
  product_edit: 'Producto editado',
}

/** Títulos del historial del movimiento: los textos los arma el front, la API manda tipo y datos. */
export function mapTimeline(type: MovementType, events: RawEvent[], productActive?: boolean | null): TimelineEntry[] {
  return events.map((e, i) => {
    const userName = e.user?.name ?? '—'
    const reason = e.data.reason ? ` · «${e.data.reason}»` : ''
    let title: string
    switch (e.kind) {
      case 'created':
        title =
          type === 'product_edit' && typeof productActive === 'boolean'
            ? productActive ? 'Producto reactivado' : 'Producto dado de baja'
            : CREATED_TITLE[type]
        break
      case 'payment':
        title = `${e.data.status === 'voided' ? 'Cobro anulado' : 'Cobro registrado'} · ${formatMoney(parseApiMoney(e.data.amount ?? '0'))}`
        break
      case 'purchase_payment':
        title = `${e.data.status === 'voided' ? 'Pago anulado' : 'Pago registrado'} · ${formatMoney(parseApiMoney(e.data.amount ?? '0'))} · ${e.data.concept ?? GOODS_NAME}`
        break
      case 'delivered':
        title = e.data.items
          ? `Entregado · ${e.data.items.map((i) => `${i.quantity} × ${labelOf({ ...i, productName: i.name, variantId: 0, code: '' })}`).join(', ')}`
          : 'Entregada'
        break
      case 'voided':
        title = `Anulado${reason}`
        break
      default:
        title = `Recuperado${reason}`
    }
    return { id: `${e.kind}-${i}`, kind: e.kind, title, userName, at: e.at }
  })
}

const FIELD_LABELS: Record<string, string> = { name: 'Nombre', category: 'Categoría', active: 'Estado' }

const textOf = (value: unknown): string => (value === null || value === undefined ? '—' : String(value))
const moneyText = (value: unknown): string => {
  try {
    return formatMoney(parseApiMoney(value as string | number))
  } catch {
    return textOf(value)
  }
}

/** Cambios de una edición ya con rótulo y texto (los montos en pesos). */
export function mapProductChanges(changes: NonNullable<RawMovementDetail['changes']>): ProductChangeView[] {
  return changes.map((c) => {
    const on = c.variantLabel ? ` · ${c.variantLabel}` : ''
    switch (c.field) {
      case 'active':
        return { field: FIELD_LABELS.active, before: c.before ? 'Activo' : 'Inactivo', after: c.after ? 'Activo' : 'Inactivo' }
      case 'variantActive':
        return { field: `Variante${on}`, before: c.before ? 'Activa' : 'Inactiva', after: c.after ? 'Activa' : 'Inactiva' }
      case 'variantAdded':
        return { field: `Variante nueva${on}`, before: '—', after: `Precio ${moneyText(c.after)}` }
      case 'price':
        return { field: `Precio${on}`, before: moneyText(c.before), after: moneyText(c.after) }
      case 'cost':
        return { field: `Costo${on}`, before: moneyText(c.before), after: moneyText(c.after) }
      case 'stock':
        return { field: `Stock${on}`, before: textOf(c.before), after: textOf(c.after) }
      case 'code':
        return { field: `Código${on}`, before: textOf(c.before), after: textOf(c.after) }
      default:
        return { field: FIELD_LABELS[c.field] ?? `${c.field}${on}`, before: textOf(c.before), after: textOf(c.after) }
    }
  })
}

function mapSaleLines(sale: RawSale): { lines: SaleLineView[]; subtotal: number; itemDiscounts: number } {
  let subtotal = 0
  let itemDiscounts = 0
  const lines = sale.items.map((item) => {
    const unitPrice = parseApiMoney(item.unitPrice)
    const discountAmount = parseApiMoney(item.discount)
    subtotal += unitPrice * item.quantity
    itemDiscounts += discountAmount
    return {
      name: labelOf(item),
      code: item.code,
      quantity: item.quantity,
      unitPrice,
      discountAmount,
      // La API guarda el descuento en pesos, no el porcentaje con el que se cargó.
      discountPercent: null,
      total: parseApiMoney(item.lineTotal),
      itemId: item.id,
      variantId: item.variantId,
      isBackorder: item.isBackorder ?? false,
      isDelivered: item.isDelivered ?? sale.delivery.status === 'delivered',
      stock: item.stock ?? 0,
    }
  })
  return { lines, subtotal, itemDiscounts }
}

function mapPayments(raw: RawSale, saleVoided: boolean): SalePaymentView[] {
  return raw.payments
    .filter((p) => saleVoided || p.status !== 'voided')
    .map((p) => ({ id: p.id, method: p.method, amount: parseApiMoney(p.amount), at: p.createdAt, userName: p.user.name }))
}

const signedUnits = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`

const GOODS_NAME = 'Mercadería'

/** Lo que vale $0 no se muestra: no hay nada que pagar. */
function mapPurchase(raw: RawPurchase): PurchaseView {
  return {
    supplierName: raw.supplierName,
    total: parseApiMoney(raw.total),
    paid: parseApiMoney(raw.paidAmount),
    balance: parseApiMoney(raw.balance),
    concepts: raw.concepts
      .map((c) => ({
        extraCostId: c.extraCostId,
        name: c.concept ?? GOODS_NAME,
        amount: parseApiMoney(c.amount),
        paid: parseApiMoney(c.paidAmount),
        balance: parseApiMoney(c.balance),
        status: c.paymentStatus,
        payments: c.payments.map((p) => ({
          id: p.id,
          method: p.method,
          amount: parseApiMoney(p.amount),
          at: p.createdAt,
          userName: p.user.name,
          voided: p.status === 'voided',
        })),
      }))
      .filter((c) => c.amount > 0),
  }
}

/** GET /movements/:id → el view-model del detalle de cada tipo. */
export function mapMovementDetail(raw: RawMovementDetail): MovementDetail {
  const voidInfo: VoidInfo | null =
    raw.status === 'voided' && raw.voided
      ? { reason: raw.voided.reason ?? '', userName: raw.voided.by?.name ?? '—', at: raw.voided.at ?? raw.createdAt }
      : null
  const base = {
    id: raw.id,
    ref: raw.ref,
    status: raw.status,
    createdAt: raw.createdAt,
    userName: raw.user.name,
    userRole: raw.user.role ?? null,
    timeline: mapTimeline(raw.type, raw.events, raw.productActive),
    ...activeChange(raw.productActive),
    voidInfo,
  }

  switch (raw.type) {
    case 'sale': {
      const sale = raw.sale as RawSale
      const { lines, subtotal, itemDiscounts } = mapSaleLines(sale)
      return {
        ...base,
        type: 'sale',
        customerName: sale.customerName,
        customerPhone: sale.customerPhone,
        lines,
        subtotal,
        itemDiscounts,
        generalDiscount: parseApiMoney(sale.discount),
        total: parseApiMoney(sale.total),
        payments: mapPayments(sale, raw.status === 'voided'),
        paymentStatus: sale.paymentStatus,
        deliveryStatus: sale.delivery.status,
        isBackorder: sale.delivery.status === 'pending' && lines.every((l) => l.isBackorder),
        deliveredAt: sale.delivery.status === 'delivered' ? sale.delivery.at : null,
        balance: parseApiMoney(sale.balance),
        // Un encargo sin entregar todavía no salió del stock.
        unitsAffected: lines.reduce((sum, l) => sum + (l.isBackorder && !l.isDelivered ? 0 : l.quantity), 0),
        activeReturns: raw.activeReturns ?? [],
        ...(raw.originReturn ? { originReturn: raw.originReturn } : {}),
      }
    }
    case 'return': {
      const ret = raw.return as RawReturn
      const returned: ReturnedLineView[] = ret.items.map((i) => ({
        name: labelOf(i),
        code: i.code,
        quantity: i.quantity,
        condition: i.damaged ? 'damaged' : 'good',
        credit: parseApiMoney(i.unitCredit) * i.quantity,
      }))
      return {
        ...base,
        type: 'return',
        sale: { id: ret.sale.id, ref: ret.sale.number, customerName: ret.sale.customerName ?? '' },
        returned,
        replacement: ret.exchangeSale
          ? {
              sale: { id: ret.exchangeSale.id, ref: ret.exchangeSale.number },
              lines: ret.replacementItems.map((i) => ({
                name: labelOf(i),
                code: i.code,
                quantity: i.quantity,
                unitPrice: parseApiMoney(i.unitPrice),
                total: parseApiMoney(i.total),
              })),
            }
          : null,
        credit: parseApiMoney(ret.credit),
        // Reemplazo a precio de lista (antes del descuento heredado de lo devuelto y del crédito).
        replacementTotal: ret.replacementItems.reduce((sum, i) => sum + parseApiMoney(i.total), 0),
        originalDiscount: parseApiMoney(ret.originalDiscount),
        difference: parseApiMoney(ret.difference),
        reason: raw.reason ?? '',
        resolution: ret.resolution,
        // Entra lo devuelto en buen estado (lo dañado no vuelve) y sale lo del reemplazo.
        stockAffected: [
          ...ret.items.filter((i) => !i.damaged).map((i) => `${signedUnits(i.quantity)} ${labelOf(i)}`),
          ...ret.replacementItems.map((i) => `${signedUnits(-i.quantity)} ${labelOf(i)}`),
        ].join(' · '),
      }
    }
    case 'stock_in':
    case 'stock_out': {
      const lines = (raw.lines ?? []).map((l) => ({
        name: labelOf({ ...l, productName: l.name }), // acá la API manda `name`, no `productName`
        code: l.code,
        quantity: l.quantity,
        stockBefore: l.stockBefore,
        stockAfter: l.stockAfter,
      }))
      if (raw.type === 'stock_out') return { ...base, type: 'stock_out', lines, reason: raw.reason ?? '' }
      return {
        ...base,
        type: 'stock_in',
        reason: raw.reason ?? '',
        lines: lines.map((line, i) => {
          const l = (raw.lines ?? [])[i]
          return {
            ...line,
            unitCost: moneyOrNull(l.unitCost),
            subtotalCost: moneyOrNull(l.subtotalCost),
            costBefore: moneyOrNull(l.costBefore),
            priceBefore: moneyOrNull(l.priceBefore),
            priceAfter: moneyOrNull(l.priceAfter),
            finalCost: moneyOrNull(l.finalCost),
            finalSubtotal: moneyOrNull(l.finalSubtotal),
          }
        }),
        totalCost: moneyOrNull(raw.totalCost),
        extraCosts: (raw.extraCosts ?? []).map((e) => ({ concept: e.concept, amount: parseApiMoney(e.amount) })),
        extraPerUnit: moneyOrNull(raw.extraPerUnit),
        purchaseTotal: moneyOrNull(raw.purchaseTotal),
        purchase: raw.purchase ? mapPurchase(raw.purchase) : null,
        hasCosts: raw.totalCost !== undefined,
      }
    }
    case 'product_edit':
      return {
        ...base,
        type: 'product_edit',
        product: { id: (raw.product as { id: number }).id, name: raw.product?.name ?? '—' },
        changes: mapProductChanges(raw.changes ?? []),
        reason: raw.reason ?? '',
      }
    case 'product_create': {
      const name = raw.product?.name ?? '—'
      const variants: CreatedVariantView[] = (raw.variants ?? []).map((v) => ({
        name: v.label ? `${name} · ${v.label}` : name,
        code: v.code,
        price: parseApiMoney(v.price),
        initialStock: v.initialStock,
      }))
      return {
        ...base,
        type: 'product_create',
        reason: raw.reason ?? '',
        product: { id: (raw.product as { id: number }).id, name },
        variants,
        category: raw.category ?? '—',
        attributes: raw.attributes || '—',
      }
    }
  }
}
