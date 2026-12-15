import { ApiNotConnectedError } from '../lib/errors'
import type {
  CreatedProduct,
  CreateProductPayload,
  UpdatedProduct,
  UpdateProductPayload,
} from '../types/product-form'
import type { ProductDetail, ProductFilters, ProductList } from '../types/products'

const EMPTY_PRODUCTS: ProductList = {
  categories: [],
  totals: { products: 0, variants: 0, units: 0 },
  items: [],
}

export async function getProducts(filters: ProductFilters): Promise<ProductList> {
  // TODO(api): GET /products?q=&category=&stock=
  void filters
  return EMPTY_PRODUCTS
}

/** `null` = el producto no existe (404 real). */
export async function getProduct(id: string): Promise<ProductDetail | null> {
  // TODO(api): GET /products/:id (un 404 de la API debe resolver null)
  void id
  return null
}

export async function createProduct(payload: CreateProductPayload): Promise<CreatedProduct> {
  // TODO(api): POST /products
  void payload
  throw new ApiNotConnectedError('POST /products')
}

export async function updateProduct(id: string, payload: UpdateProductPayload): Promise<UpdatedProduct> {
  // TODO(api): PATCH /products/:id
  void id
  void payload
  throw new ApiNotConnectedError('PATCH /products/:id')
}
