import { Badge } from '../../components/ui/Badge'
import type { ShortageVariant } from '../../types/products'

/** Las variantes en falta de un producto (filtro "Falta stock"). */
export function ShortageVariants({ variants }: { variants: ShortageVariant[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {variants.map((v) => (
        <li key={v.variantId} className="flex items-center gap-2.5">
          <span className="min-w-0 flex-1 truncate text-body-sm text-ink-700">{v.label || 'Variante única'}</span>
          <span className="text-body-sm font-semibold text-text tabular-nums">{`${v.stock} u.`}</span>
          <span className="flex w-[104px] justify-end">
            <Badge tone={v.stock <= 0 ? 'danger' : 'warning'} dot>
              {v.stock <= 0 ? 'Sin stock' : 'Poco stock'}
            </Badge>
          </span>
        </li>
      ))}
    </ul>
  )
}
