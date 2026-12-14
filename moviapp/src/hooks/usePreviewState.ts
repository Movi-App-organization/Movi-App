import { useSearchParams } from 'react-router'

export type PreviewState = 'loading' | 'empty' | 'error' | 'notfound'

const VALID: readonly string[] = ['loading', 'empty', 'error', 'notfound']

/**
 * Solo en desarrollo: `?preview=loading|empty|error|notfound` fuerza el estado de los hooks de datos.
 * En producción siempre devuelve null (el bloque se elimina del bundle).
 */
export function usePreviewState(): PreviewState | null {
  const [params] = useSearchParams()
  if (!import.meta.env.DEV) return null
  const value = params.get('preview')
  return value && VALID.includes(value) ? (value as PreviewState) : null
}
