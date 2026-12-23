import { z } from 'zod'
import { parsePrice, parseQty } from '../../../utils/product-form'

const price = z
  .string()
  .trim()
  .min(1, 'Ingresá el precio.')
  .refine((v) => parsePrice(v) !== null, 'Precio inválido.')

const cost = z
  .string()
  .trim()
  .min(1, 'Ingresá el costo.')
  .refine((v) => parsePrice(v) !== null, 'Costo inválido.')

const qty = z
  .string()
  .trim()
  .min(1, 'Ingresá la cantidad.')
  .refine((v) => parseQty(v) !== null, 'Solo números enteros.')

export const editSchema = z.object({
  name: z.string().trim().min(1, 'Escribí el nombre del producto.').max(150, 'Máximo 150 caracteres.'),
  categoryId: z.string().min(1, 'Elegí una categoría.'),
  variants: z.array(z.object({ id: z.string(), cost, price, stock: qty })),
  reason: z
    .string()
    .trim()
    .min(3, 'Contanos por qué cambiás el producto (mínimo 3 letras) para poder guardarlo.')
    .max(255, 'Máximo 255 caracteres.'),
})

export type EditFormValues = z.infer<typeof editSchema>
