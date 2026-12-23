/** Tipos de los formularios de Registrar y Editar producto. Montos en pesos enteros. */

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

/** Solo lo que cambió. `stockAdjustment` es la diferencia contra el valor al abrir el formulario. */
export type UpdateProductPayload = {
  reason: string
  name?: string
  categoryId?: string | number
  variants: { id: string | number; price?: number; cost?: number; stockAdjustment?: number }[]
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
    variants: { id: string | number; price: number; cost?: number; stock: number }[]
  }
}
