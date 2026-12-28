import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FILTERS } from '../features/movements/filters'
import { searchMovements } from '../services/movements-service'
import { useMovements } from './useMovements'

type Options = {
  queryKey: unknown[]
  queryFn: (ctx: { pageParam: number }) => unknown
  initialPageParam: number
  getNextPageParam: (last: { page: number; total: number }) => number | undefined
}

// Sin DOM: se reemplaza React Query por uno que guarda lo que el hook le pide.
const query = vi.hoisted(() => ({ options: null as unknown }))
vi.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: (options: unknown) => {
    query.options = options
    return { data: undefined }
  },
}))
vi.mock('../services/movements-service', () => ({ MOVEMENTS_PAGE_SIZE: 30, searchMovements: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-28T15:00:00Z'))
})
afterEach(() => vi.useRealTimers())

const filters = { ...DEFAULT_FILTERS, q: '  remera ', type: 'sale' as const, userId: '4', productId: '9' }
const resolved = { q: 'remera', type: 'sale', from: '2026-12-22', to: '2026-12-28', userId: '4', productId: '9' }

describe('useMovements', () => {
  it('pide el listado igual que siempre: clave, parámetros y paginado', () => {
    useMovements(filters)
    const options = query.options as Options

    expect(options.queryKey).toEqual(['movements', resolved])
    options.queryFn({ pageParam: 2 })
    expect(searchMovements).toHaveBeenCalledWith({ ...resolved, page: 2 })
    expect(options.initialPageParam).toBe(1)
    expect(options.getNextPageParam({ page: 1, total: 31 })).toBe(2)
    expect(options.getNextPageParam({ page: 2, total: 31 })).toBeUndefined()
  })

  it('devuelve los parámetros resueltos, los mismos que usa el listado', () => {
    const result = useMovements(filters)

    expect(result.params).toEqual(resolved)
    expect((query.options as Options).queryKey[1]).toBe(result.params)
  })
})
