import { ApiError, apiDownload, apiFetch } from '../lib/api'
import { readStockNotZero } from '../lib/apiErrors'
import type { HiddenStock } from '../lib/apiErrors'
import { deactivationStock } from '../features/products/deactivation'
import type { CreatedProduct, CreateProductPayload, UpdatedProduct, UpdateProductPayload } from '../types/product-form'
import type { ProductDetail, ProductFilters, ProductsPage } from '../types/products'
import { resolveNewVariants } from './attributes-service'
import { mapCreatedProduct, mapProductDetail, mapProductsPage, mapUpdatedProduct } from './products-mappers'
import type { RawCreatedProduct, RawProductDetail, RawProductList, RawUpdatedProduct } from './products-mappers'

export const PRODUCTS_PAGE_SIZE = 30

/** Filtros de la pantalla → query de la API, sin paginado: la usan el listado y la exportación. */
function productFilterQuery(filters: ProductFilters): [string, string][] {
  const query: [string, string][] = [['active', String(filters.stock !== 'inactive')]]
  const q = filters.q.trim()
  if (q) query.push(['q', q])
  if (filters.categoryId) query.push(['categoryId', filters.categoryId])
  if (filters.stock === 'out' || filters.stock === 'low') query.push(['stock', filters.stock])
  return query
}

/** Una página del listado: productos activos o, con el filtro Inactivos, los dados de baja. */
export async function getProducts(filters: ProductFilters, page = 1): Promise<ProductsPage> {
  const params = new URLSearchParams([['page', String(page)], ['limit', String(PRODUCTS_PAGE_SIZE)], ...productFilterQuery(filters)])
  return mapProductsPage(await apiFetch<RawProductList>(`/products?${params.toString()}`))
}

export const exportProducts = (filters: ProductFilters) =>
  apiDownload(`/products/export?${new URLSearchParams(productFilterQuery(filters)).toString()}`)

export const exportProductHistory = (id: string | number) =>
  apiDownload(`/products/${encodeURIComponent(String(id))}/history/export`)

/** `null` = el producto no existe (404 real). */
export async function getProduct(id: string): Promise<ProductDetail | null> {
  try {
    return mapProductDetail(await apiFetch<RawProductDetail>(`/products/${encodeURIComponent(id)}`))
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export async function createProduct(payload: CreateProductPayload): Promise<CreatedProduct> {
  const body = {
    name: payload.name,
    categoryId: Number(payload.categoryId),
    attributes: payload.attributes,
    variants: payload.variants.map((v) => ({ values: v.values, price: v.price, cost: v.cost })),
  }
  return mapCreatedProduct(await apiFetch<RawCreatedProduct>('/products', { method: 'POST', body }))
}

/** Alguna variante a dar de baja ya tiene stock: no se guarda nada. */
export class VariantHasStockError extends Error {
  stock: number
  variantId: number | string
  constructor(stock: number, variantId: number | string) {
    super('La variante tiene stock')
    this.name = 'VariantHasStockError'
    this.stock = stock
    this.variantId = variantId
  }
}

/** Vuelve a pedir el producto antes de dar de baja; la API también controla el stock. */
export async function deactivateProduct(
  id: string,
  reason: string,
): Promise<{ status: 'done' } | { status: 'has-stock'; stock: number; hidden?: HiddenStock[] }> {
  const fresh = await getProduct(id)
  if (fresh && !fresh.active) return { status: 'done' }
  if (fresh) {
    const { total, hidden } = deactivationStock(fresh)
    if (total > 0) return { status: 'has-stock', stock: total, ...(hidden.length > 0 ? { hidden } : {}) }
  }
  try {
    await updateProduct(id, { reason, active: false, variants: [] })
  } catch (err) {
    const [blocked] = readStockNotZero(err)
    if (blocked) return { status: 'has-stock', stock: blocked.stock, ...(blocked.inactiveVariants ? { hidden: blocked.inactiveVariants } : {}) }
    throw err
  }
  return { status: 'done' }
}

export async function reactivateProduct(id: string, reason: string): Promise<void> {
  await updateProduct(id, { reason, active: true, variants: [] })
}

export async function updateProduct(id: string, payload: UpdateProductPayload): Promise<UpdatedProduct> {
  const removed = new Set(payload.variants.filter((v) => v.active === false).map((v) => String(v.id)))
  if (removed.size > 0) {
    const fresh = await getProduct(id)
    const stocked = fresh?.variants.find((v) => removed.has(String(v.id)) && v.stock > 0)
    if (stocked) throw new VariantHasStockError(stocked.stock, stocked.id)
  }
  // Los valores nuevos se crean recién acá, al guardar.
  const add = payload.add?.length ? await resolveNewVariants(payload.add) : []

  const body: Record<string, unknown> = { reason: payload.reason }
  if (payload.name !== undefined) body.name = payload.name
  if (payload.categoryId !== undefined) body.categoryId = Number(payload.categoryId)
  if (payload.active !== undefined) body.active = payload.active
  if (payload.variants.length > 0 || add.length > 0) {
    body.variants = {
      ...(add.length > 0 ? { add } : {}),
      ...(payload.variants.length > 0 ? { update: payload.variants.map((v) => ({
        id: Number(v.id),
        ...(v.price !== undefined ? { price: v.price } : {}),
        ...(v.cost !== undefined ? { cost: v.cost } : {}),
        ...(v.stockAdjustment !== undefined ? { stockAdjustment: v.stockAdjustment } : {}),
        ...(v.active !== undefined ? { active: v.active } : {}),
      })) } : {}),
    }
  }
  try {
    return mapUpdatedProduct(
      await apiFetch<RawUpdatedProduct>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
    )
  } catch (err) {
    const blocked = readStockNotZero(err).find((b) => b.variantId !== null)
    if (blocked?.variantId != null && removed.size > 0) throw new VariantHasStockError(blocked.stock, blocked.variantId)
    throw err
  }
}
