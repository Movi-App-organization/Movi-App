import { usePreviewState } from './usePreviewState'

/** Misma forma que devolverá `useQuery`, para poder cambiar solo el interior de cada hook. */
export type QueryResult<T> = {
  data: T | null
  isLoading: boolean
  error: Error | null
  refetch: () => void
}

/**
 * Reemplazo temporal de `useQuery` mientras no hay API: sin `?preview` queda cargando.
 * `empty` es la estructura vacía (arrays vacíos y ceros) que define cada hook.
 */
export function usePlaceholderQuery<T>(empty: T): QueryResult<T> {
  const preview = usePreviewState()

  // TODO(api): refetch volverá a pedir los datos (queryClient / useQuery().refetch)
  const refetch = () => {}

  switch (preview) {
    case 'empty':
      return { data: empty, isLoading: false, error: null, refetch }
    case 'error':
      return { data: null, isLoading: false, error: new Error('preview:error'), refetch }
    case 'notfound':
      return { data: null, isLoading: false, error: null, refetch }
    default:
      return { data: null, isLoading: true, error: null, refetch }
  }
}
