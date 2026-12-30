import type { ProductFilters } from '../../types/products'

/** Los filtros viven en la URL (?q=&categoria=&stock=). */
export function readProductFilters(params: URLSearchParams, isAdmin: boolean): ProductFilters {
  const stock = params.get('stock')
  return {
    q: params.get('q') ?? '',
    categoryId: params.get('categoria') || null,
    // "agotado" era el nombre viejo del filtro: se sigue aceptando por si queda algún enlace.
    stock:
      stock === 'out' || stock === 'agotado' ? 'out' : stock === 'low' ? 'low' : stock === 'inactive' && isAdmin ? 'inactive' : null,
  }
}
