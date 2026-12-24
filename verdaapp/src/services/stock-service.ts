import { apiFetch } from '../lib/api'
import { parseApiMoney } from '../utils/money'
import type { StockInPayload, StockItemPayload, StockMovementResult, StockOutPayload, VariantResult } from '../types/stock'

export const VARIANT_SEARCH_LIMIT = 20

type RawVariantHit = { variantId: number; productName: string; label: string; code: string; stock: number; price: string; cost?: string; purchaseCost?: string }

/** Variantes activas de productos activos, también las que tienen stock 0 (se pueden ingresar). */
export async function searchVariants(q: string): Promise<VariantResult[]> {
  const params = new URLSearchParams({ q, limit: String(VARIANT_SEARCH_LIMIT) })
  const rows = await apiFetch<RawVariantHit[]>(`/variants?${params.toString()}`)
  return rows.map((r) => ({
    variantId: r.variantId,
    productName: r.productName,
    label: r.label,
    code: r.code,
    stock: r.stock,
    price: parseApiMoney(r.price),
    ...(r.cost !== undefined ? { cost: parseApiMoney(r.cost) } : {}),
    ...(r.purchaseCost !== undefined ? { purchaseCost: parseApiMoney(r.purchaseCost) } : {}),
  }))
}

type RawStockMovement = { id: number; ref: string; createdAt: string; units: number }

/** La API devuelve el movimiento completo; la pantalla solo usa estos cuatro datos. */
export function mapStockMovement(raw: RawStockMovement): StockMovementResult {
  return { id: raw.id, ref: raw.ref, createdAt: raw.createdAt, units: raw.units }
}

// variantId puede venir como string del borrador guardado; la API exige número.
const toApiItems = (items: StockItemPayload[]) =>
  items.map((i) => ({ variantId: Number(i.variantId), quantity: i.quantity }))

/** 201: ingreso registrado. Roles: solo admin. Sin `reason` (la API lo acepta, el diseño no lo pide). */
export async function createStockIn(payload: StockInPayload): Promise<StockMovementResult> {
  const raw = await apiFetch<RawStockMovement>('/movements/stock-in', {
    method: 'POST',
    body: {
      items: payload.items.map((i) => ({
        variantId: Number(i.variantId),
        quantity: i.quantity,
        unitCost: i.unitCost,
        ...(i.price !== undefined ? { price: i.price } : {}),
      })),
      ...(payload.extraCosts?.length ? { extraCosts: payload.extraCosts } : {}),
      ...(payload.supplierName ? { supplierName: payload.supplierName } : {}),
      ...(payload.payment ? { payment: payload.payment } : {}),
    },
  })
  return mapStockMovement(raw)
}

/** 201: egreso registrado. Solo admin. 409 INSUFFICIENT_STOCK si no alcanza (details con el disponible). */
export async function createStockOut(payload: StockOutPayload): Promise<StockMovementResult> {
  const raw = await apiFetch<RawStockMovement>('/movements/stock-out', {
    method: 'POST',
    body: { reason: payload.reason, items: toApiItems(payload.items) },
  })
  return mapStockMovement(raw)
}
