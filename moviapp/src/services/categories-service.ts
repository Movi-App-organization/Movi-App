import { ApiNotConnectedError } from '../lib/errors'
import type { Category } from '../types/product-form'

export async function getCategories(): Promise<Category[]> {
  // TODO(api): GET /categories
  return []
}

export async function createCategory(name: string): Promise<Category> {
  // TODO(api): POST /categories
  void name
  throw new ApiNotConnectedError('POST /categories')
}
