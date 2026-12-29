import { useQueryClient } from '@tanstack/react-query'

/** Lo que cambia con una importación. */
const KEYS = ['products', 'movements', 'variants', 'sale-variants', 'dashboard', 'attributes', 'categories']

export function useInvalidateImport() {
  const qc = useQueryClient()
  return () => {
    for (const key of KEYS) void qc.invalidateQueries({ queryKey: [key] })
  }
}
