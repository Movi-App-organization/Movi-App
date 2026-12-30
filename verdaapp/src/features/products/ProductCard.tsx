import { Link } from 'react-router'
import { Badge, StockBadge } from '../../components/ui/Badge'
import type { ProductListItem } from '../../types/products'
import { formatPriceFrom } from '../../utils/format'
import { AttributeChip } from './ProductsTable'
import { ShortageVariants } from './ShortageVariants'

/** Tarjeta mobile (< md). */
export function ProductCard({ product: p }: { product: ProductListItem }) {
  return (
    <Link
      to={`/productos/${p.id}`}
      className="press flex flex-col gap-2.5 rounded-card border border-border bg-surface p-3.5 transition-[background-color,border-color] duration-fast active:border-primary-200 active:bg-ink-50 motion-safe:transition-transform"
    >
      <div className="flex justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-body font-semibold text-text">{p.name}</p>
          <p className="mt-0.5 text-[11.5px] text-text-muted">
            <span className="font-mono">#{p.id}</span> · {p.category}
          </p>
        </div>
        <p className="whitespace-nowrap text-body font-bold tabular-nums">{formatPriceFrom(p.price, p.maxPrice)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12.5px] font-semibold text-ink-600 tabular-nums">{p.variantCount} var.</span>
        {p.attributeSummary.map((a) => (
          <AttributeChip key={a}>{a}</AttributeChip>
        ))}
        <span className="flex-1" />
        {p.stockStatus === 'ok' && p.outOfStockCount > 0 && (
          <Badge tone="warning" dot>
            {p.outOfStockCount} sin stock
          </Badge>
        )}
        {!(p.shortageVariants && p.stockStatus === 'ok') && (
          <StockBadge status={p.stockStatus}>{p.stockStatus === 'out' ? 'Agotado' : `${p.totalStock} u.`}</StockBadge>
        )}
      </div>
      {p.shortageVariants && (
        <div className="border-t border-ink-100 pt-2.5">
          <ShortageVariants variants={p.shortageVariants} />
        </div>
      )}
    </Link>
  )
}
