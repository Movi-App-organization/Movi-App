import { apiFetch } from '../lib/api'
import type { NewVariantPayload } from '../types/product-form'
import { normalizeText } from '../utils/product-form'

export type Attribute = { id: number; name: string; values: { id: number; value: string }[] }

export function getAttributes(): Promise<Attribute[]> {
  return apiFetch<Attribute[]>('/attributes')
}

/**
 * Falló la carga de un valor nuevo: el producto NO se llegó a guardar (no hay que comprobar nada).
 * Los valores que sí se crearon quedan, y al reintentar se reutilizan.
 */
export class NewValueError extends Error {
  constructor(cause: unknown) {
    super('No se pudo crear un valor nuevo', { cause })
    this.name = 'NewValueError'
  }
}

/** Cambia los nombres por `valueIds`, creando solo los valores que no existen (sin mirar mayúsculas ni tildes). */
export async function resolveNewVariants(variants: NewVariantPayload[]) {
  try {
    const attributes = await getAttributes()
    const resolved = []
    for (const variant of variants) {
      const valueIds: number[] = []
      for (const [name, text] of Object.entries(variant.values)) {
        const attribute = attributes.find((a) => normalizeText(a.name) === normalizeText(name))
        if (!attribute) throw new Error(`No existe el atributo ${name}`)
        let value = attribute.values.find((v) => normalizeText(v.value) === normalizeText(text))
        if (!value) {
          value = await apiFetch<{ id: number; value: string }>(`/attributes/${attribute.id}/values`, {
            method: 'POST',
            body: { value: text.trim() },
          })
          attribute.values.push(value)
        }
        valueIds.push(value.id)
      }
      resolved.push({ valueIds, price: variant.price, cost: variant.cost })
    }
    return resolved
  } catch (err) {
    throw new NewValueError(err)
  }
}
