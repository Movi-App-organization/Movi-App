import { useQuery } from '@tanstack/react-query'
import { getAttributes } from '../services/attributes-service'

/** Atributos del negocio con sus valores: sugerencias al agregar una variante. */
export function useAttributes() {
  return useQuery({ queryKey: ['attributes'], queryFn: getAttributes }).data ?? []
}
