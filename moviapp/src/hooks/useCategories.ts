import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createCategory, getCategories } from '../services/categories-service'
import type { Category } from '../types/product-form'

const KEY = ['categories']

export function useCategories() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: KEY, queryFn: getCategories })
  return { categories: data ?? [], isLoading, error, refetch }
}

export function useCreateCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createCategory,
    onSuccess: (created) => {
      qc.setQueryData<Category[]>(KEY, (old) => [...(old ?? []), created])
    },
  })
}
