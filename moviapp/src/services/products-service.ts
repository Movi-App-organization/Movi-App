import { ApiError, apiFetch } from '../lib/api'
import type { CreatedProduct, CreateProductPayload, UpdatedProduct, UpdateProductPayload } from '../types/product-form'
import type { ProductDetail, ProductFilters, ProductsPage } from '../types/products'
import { resolveNewVariants } from './attributes-service'
import { mapCreatedProduct, mapProductDetail, mapProductsPage, mapUpdatedProduct } from './products-mappers'
import type { RawCreatedProduct, RawProductDetail, RawProductList, RawUpdatedProduct } from './products-mappers'

export const PRODUCTS_PAGE_SIZE = 30

/** Una página del listado. Solo productos activos: los anulados no se ofrecen en la app. */
export async function getProducts(filters: ProductFilters, page = 1): Promise<ProductsPage> {
  const params = new URLSearchParams({ page: String(page), limit: String(PRODUCTS_PAGE_SIZE), active: 'true' })
  const q = filters.q.trim()
  if (q) params.set('q', q)
  if (filters.categoryId) params.set('categoryId', filters.categoryId)
  if (filters.stock) params.set('stock', filters.stock)
  return mapProductsPage(await apiFetch<RawProductList>(`/products?${params.toString()}`))
}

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
  constructor(stock: number) {
    super('La variante tiene stock')
    this.name = 'VariantHasStockError'
    this.stock = stock
  }
}

/** Vuelve a pedir el producto antes de dar de baja: la API no controla el stock. */
export async function deactivateProduct(
  id: string,
  reason: string,
): Promise<{ status: 'done' } | { status: 'has-stock'; stock: number }> {
  const fresh = await getProduct(id)
  if (fresh && !fresh.active) return { status: 'done' }
  if (fresh && fresh.totalStock > 0) return { status: 'has-stock', stock: fresh.totalStock }
  await updateProduct(id, { reason, active: false, variants: [] })
  return { status: 'done' }
}

export async function updateProduct(id: string, payload: UpdateProductPayload): Promise<UpdatedProduct> {
  const removed = new Set(payload.variants.filter((v) => v.active === false).map((v) => String(v.id)))
  if (removed.size > 0) {
    const fresh = await getProduct(id)
    const stocked = fresh?.variants.find((v) => removed.has(String(v.id)) && v.stock > 0)
    if (stocked) throw new VariantHasStockError(stocked.stock)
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
  return mapUpdatedProduct(
    await apiFetch<RawUpdatedProduct>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  )
}
