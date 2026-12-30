import type { MovementStatus, MovementType } from '../types/dashboard'
import type { CreatedProduct, UpdatedProduct } from '../types/product-form'
import type {
  ProductAttribute,
  ProductDetail,
  ProductHistoryEntry,
  ProductListItem,
  ProductVariant,
  ShortageVariant,
  ProductsPage,
  ProductTotals,
} from '../types/products'
import { parseApiMoney } from '../utils/money'
import { describeHistory } from '../utils/product-history'
import type { RawHistoryChange } from '../utils/product-history'

/* Formas reales de la API (backend.md). Solo este archivo las conoce: las pantallas usan src/types. */

type RawValue = { attributeName: string; value: string }
type RawVariant = { id: number; code: string; price: string; cost?: string; stock: number; active: boolean; values: RawValue[] }
type RawAttribute = { name: string; values: string[] }

type RawProductBase = {
  id: number
  name: string
  active: boolean
  categoryId: number
  categoryName: string | null
  variantCount: number
  totalStock: number
  stockStatus: 'ok' | 'out'
  outOfStockCount: number
  minPrice: string | null
  maxPrice: string | null
  attributes: RawAttribute[]
  variants: RawVariant[]
  shortageVariants?: ShortageVariant[]
}

export type RawProductList = {
  items: RawProductBase[]
  page: number
  limit: number
  total: number
  totals: ProductTotals
  shortageCount?: number
}

type RawHistoryEntry = {
  id: number
  ref: string
  type: MovementType
  productActive?: boolean | null
  status: MovementStatus
  userId: number
  userName: string
  reason: string | null
  createdAt: string
  units: number
  changes: RawHistoryChange[]
}

export type RawProductDetail = RawProductBase & {
  createdAt: string
  creationVoided?: boolean
  soldThisMonth: number
  history: RawHistoryEntry[]
}

type RawMovement = { id: number; ref: string; createdAt: string }

export type RawCreatedProduct = RawProductBase & { movement: RawMovement }
export type RawUpdatedProduct = RawProductBase & { movement: RawMovement }

const price = (value: string | null) => (value === null ? 0 : parseApiMoney(value))

export function mapAttributeSummary(attributes: ProductAttribute[]): string[] {
  return attributes.map((a) => `${a.name} (${a.values.length})`)
}

export function mapListItem(raw: RawProductBase): ProductListItem {
  return {
    id: raw.id,
    name: raw.name,
    category: raw.categoryName ?? '',
    variantCount: raw.variantCount,
    attributeSummary: mapAttributeSummary(raw.attributes),
    price: price(raw.minPrice),
    maxPrice: price(raw.maxPrice),
    totalStock: raw.totalStock,
    stockStatus: raw.stockStatus,
    outOfStockCount: raw.outOfStockCount,
    ...(raw.shortageVariants ? { shortageVariants: raw.shortageVariants } : {}),
  }
}

export function mapProductsPage(raw: RawProductList): ProductsPage {
  return { items: raw.items.map(mapListItem), total: raw.total, page: raw.page, limit: raw.limit, totals: raw.totals,
    ...(raw.shortageCount !== undefined ? { shortageCount: raw.shortageCount } : {}) }
}

function mapVariant(raw: RawVariant): ProductVariant {
  return {
    id: raw.id,
    code: raw.code,
    values: Object.fromEntries(raw.values.map((v) => [v.attributeName, v.value])),
    price: parseApiMoney(raw.price),
    ...(raw.cost !== undefined ? { cost: parseApiMoney(raw.cost) } : {}),
    stock: raw.stock,
  }
}

function mapHistoryEntry(raw: RawHistoryEntry): ProductHistoryEntry {
  return {
    id: raw.id,
    ref: raw.ref,
    type: raw.type,
    ...(typeof raw.productActive === 'boolean' ? { productActive: raw.productActive } : {}),
    status: raw.status,
    detail: describeHistory({ type: raw.type, units: raw.units, changes: raw.changes }),
    userId: raw.userId,
    userName: raw.userName,
    reason: raw.reason,
    units: raw.units,
    createdAt: raw.createdAt,
  }
}

export function mapProductDetail(raw: RawProductDetail): ProductDetail {
  return {
    id: raw.id,
    name: raw.name,
    active: raw.active,
    creationVoided: raw.creationVoided === true,
    category: raw.categoryName ?? '',
    categoryId: raw.categoryId,
    createdAt: raw.createdAt,
    totalStock: raw.totalStock,
    variantCount: raw.variantCount,
    price: price(raw.minPrice),
    maxPrice: price(raw.maxPrice),
    soldThisMonth: raw.soldThisMonth,
    attributes: raw.attributes.map((a) => ({ name: a.name, values: a.values })),
    // La app solo muestra variantes activas (las inactivas no se pueden vender ni ingresar).
    variants: raw.variants.filter((v) => v.active).map(mapVariant),
    inactiveVariants: raw.variants.filter((v) => !v.active).map(mapVariant),
    history: raw.history.map(mapHistoryEntry),
  }
}

export function mapCreatedProduct(raw: RawCreatedProduct): CreatedProduct {
  return { id: raw.id, movementRef: raw.movement.ref, createdAt: raw.movement.createdAt }
}

export function mapUpdatedProduct(raw: RawUpdatedProduct): UpdatedProduct {
  return {
    movementId: raw.movement.id,
    movementRef: raw.movement.ref,
    createdAt: raw.movement.createdAt,
    product: {
      name: raw.name,
      category: raw.categoryName ?? '',
      categoryId: raw.categoryId,
      totalStock: raw.totalStock,
      attributes: raw.attributes.map((a) => ({ name: a.name, values: a.values })),
      variants: raw.variants.filter((v) => v.active).map(mapVariant),
      inactiveVariants: raw.variants.filter((v) => !v.active).map(mapVariant),
    },
  }
}
