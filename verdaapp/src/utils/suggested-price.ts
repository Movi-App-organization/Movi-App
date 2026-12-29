/**
 * costo final × (1 + porcentaje / 100), al múltiplo de $50 más cercano. El empate sube, igual que el
 * adicional por unidad en la API (utils/purchase-costs.js). `null` = no hay sugerido.
 * Se divide una sola vez, sobre enteros, para que el empate sea exacto.
 */
export function suggestedPrice(finalCost: number, markup: number): number | null {
  if (markup <= 0) return null
  const price = Math.round((finalCost * (100 + markup)) / 5000) * 50
  return price > 0 ? price : null
}

/** Ganancia sobre el costo, en %. `null` con costo 0: no hay sobre qué calcular. */
export const gainPct = (price: number, cost: number): number | null =>
  cost > 0 ? Math.round(((price - cost) / cost) * 100) : null
