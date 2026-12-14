import type { ProductFilters, ProductList } from '../types/products'
import { usePlaceholderQuery } from './usePlaceholderQuery'

const EMPTY_PRODUCTS: ProductList = {
  categories: [],
  totals: { products: 0, variants: 0, units: 0 },
  items: [],
}

export function useProducts(filters: ProductFilters) {
  // TODO(api): conectar GET /products?q=&category=&stock= (reemplazar por useQuery con `filters` en la key)
  void filters
  return usePlaceholderQuery<ProductList>(EMPTY_PRODUCTS)
}
