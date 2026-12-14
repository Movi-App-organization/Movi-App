import { Badge } from '../../components/ui/Badge'
import type { ProductVariant } from '../../types/products'
import { getVariantStockStatus } from '../../utils/stock'

/** Alerta de variantes con stock bajo o agotadas. No renderiza nada si no hay. */
export function LowStockAlert({ variants }: { variants: ProductVariant[] }) {
  const low = variants.filter((v) => getVariantStockStatus(v.stock) === 'low').length
  const out = variants.filter((v) => getVariantStockStatus(v.stock) === 'out').length
  const parts = [
    low > 0 && `${low} ${low === 1 ? 'variante con stock bajo' : 'variantes con stock bajo'}`,
    out > 0 && `${out} ${out === 1 ? 'agotada' : 'agotadas'}`,
  ].filter(Boolean)
  if (parts.length === 0) return null

  return (
    <Badge tone="warning" dot className="self-start">
      {parts.join(' · ')}
    </Badge>
  )
}
