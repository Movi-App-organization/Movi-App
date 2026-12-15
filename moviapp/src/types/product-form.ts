/** Tipos de los formularios de Registrar y Editar producto. Ajustables cuando existan los endpoints. */

export type Category = { id: string | number; name: string }

export type CreateProductPayload = {
  name: string
  categoryId: string | number
  attributes: { name: string; values: string[] }[]
  variants: { values: Record<string, string>; price: number; stock: number }[]
}

export type CreatedProduct = {
  id: string | number
  /** Ingreso inicial generado, p. ej. "I-0058". */
  movementRef?: string
  createdAt?: string
}

export type UpdateProductPayload = {
  name: string
  categoryId: string | number
  baseCode: string
  /** Solo las variantes modificadas. */
  variants: { id: string | number; price: number; stock: number }[]
  reason: string
}

export type UpdatedProduct = {
  movementRef?: string
  createdAt?: string
}
