import { apiFetch } from '../lib/api'
import type { Category } from '../types/product-form'

export async function getCategories(): Promise<Category[]> {
  const rows = await apiFetch<{ id: number; name: string }[]>('/categories')
  return rows.map((c) => ({ id: c.id, name: c.name }))
}

export async function createCategory(name: string): Promise<Category> {
  const c = await apiFetch<{ id: number; name: string }>('/categories', { method: 'POST', body: { name } })
  return { id: c.id, name: c.name }
}
