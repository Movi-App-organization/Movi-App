import { ApiError, apiFetch } from '../lib/api'
import type { CreatedProduct, CreateProductPayload, UpdatedProduct, UpdateProductPayload } from '../types/product-form'
import type { ProductDetail, ProductFilters, ProductsPage } from '../types/products'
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

export async function updateProduct(id: string, payload: UpdateProductPayload): Promise<UpdatedProduct> {
  const body: Record<string, unknown> = { reason: payload.reason }
  if (payload.name !== undefined) body.name = payload.name
  if (payload.categoryId !== undefined) body.categoryId = Number(payload.categoryId)
  if (payload.variants.length > 0) {
    body.variants = {
      update: payload.variants.map((v) => ({
        id: Number(v.id),
        ...(v.price !== undefined ? { price: v.price } : {}),
        ...(v.cost !== undefined ? { cost: v.cost } : {}),
        ...(v.stockAdjustment !== undefined ? { stockAdjustment: v.stockAdjustment } : {}),
      })),
    }
  }
  return mapUpdatedProduct(
    await apiFetch<RawUpdatedProduct>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  )
}
