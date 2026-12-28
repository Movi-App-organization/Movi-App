/** Tipos de los formularios de Registrar y Editar producto. Montos en pesos enteros. */

import type { ProductAttribute, ProductVariant } from './products'

export type Category = { id: string | number; name: string }

export type CreateProductPayload = {
  name: string
  categoryId: string | number
  attributes: { name: string; values: string[] }[]
  /** El producto nace sin stock: las unidades se cargan con un ingreso. */
  variants: { values: Record<string, string>; price: number; cost: number }[]
}

export type CreatedProduct = {
  id: string | number
  /** Movimiento de alta, p. ej. "P-0030". */
  movementRef?: string
  createdAt?: string
}

/** Variante nueva desde Editar: valores por nombre de atributo. Nace con stock 0. */
export type NewVariantPayload = { values: Record<string, string>; price: number; cost: number }

/** Solo lo que cambió. `stockAdjustment` es la diferencia contra el valor al abrir el formulario. */
export type UpdateProductPayload = {
  reason: string
  name?: string
  categoryId?: string | number
  /** `false` = dar de baja el producto. */
  active?: boolean
  variants: { id: string | number; price?: number; cost?: number; stockAdjustment?: number; active?: boolean }[]
  add?: NewVariantPayload[]
}

export type UpdatedProduct = {
  movementId?: number | string
  /** Movimiento de edición, p. ej. "P-0031". */
  movementRef?: string
  createdAt?: string
  /** Cómo quedó el producto: sirve para que el formulario parta de ahí sin pedirlo otra vez. */
  product: {
    name: string
    category: string
    categoryId: string | number
    totalStock: number
    attributes: ProductAttribute[]
    variants: ProductVariant[]
    inactiveVariants: ProductVariant[]
  }
}
