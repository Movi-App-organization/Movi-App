export type NotReverted = { entity: string; id: number; field: string }

/** Aviso de lo que no volvió al anular o recuperar, o null si volvió todo. */
export function notRevertedText(items: NotReverted[]): string | null {
  if (items.length === 0) return null
  const cost = items.some((i) => i.field === 'cost')
  const price = items.some((i) => i.field === 'price')
  if (!cost && !price) return 'Algunos datos no se pudieron revertir.'
  const what = cost && price ? 'El costo y el precio no cambiaron' : cost ? 'El costo no cambió' : 'El precio no cambió'
  const variants = new Set(items.filter((i) => i.field === 'cost' || i.field === 'price').map((i) => i.id)).size
  return variants === 1
    ? `${what}: hay un movimiento más nuevo.`
    : `${what} en ${variants} variantes: hay movimientos más nuevos.`
}
