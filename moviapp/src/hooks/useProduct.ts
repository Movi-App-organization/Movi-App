import type { ProductDetail } from '../types/products'
import { usePlaceholderQuery } from './usePlaceholderQuery'
import { usePreviewState } from './usePreviewState'

const EMPTY_PRODUCT: ProductDetail = {
  id: '',
  name: '',
  baseCode: '',
  category: '',
  createdAt: '',
  totalStock: 0,
  variantCount: 0,
  price: 0,
  soldThisMonth: 0,
  attributes: [],
  variants: [],
  history: [],
}

export function useProduct(id: string | undefined) {
  // TODO(api): conectar GET /products/:id (un 404 de la API debe dar notFound: true)
  void id
  const result = usePlaceholderQuery<ProductDetail>(EMPTY_PRODUCT)
  const notFound = usePreviewState() === 'notfound'
  return { ...result, notFound }
}
