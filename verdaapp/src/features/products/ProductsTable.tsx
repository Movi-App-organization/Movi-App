import { ChevronRight } from 'lucide-react'
import { Fragment } from 'react'
import { Link, useNavigate } from 'react-router'
import { Badge, StockBadge } from '../../components/ui/Badge'
import type { ProductListItem } from '../../types/products'
import { formatPriceFrom } from '../../utils/format'
import { ShortageVariants } from './ShortageVariants'

const th = 'bg-ink-50 px-4 py-3 text-left text-caption font-semibold uppercase tracking-[0.04em] text-text-muted whitespace-nowrap'

export function AttributeChip({ children }: { children: string }) {
  return (
    <span className="inline-flex h-[22px] items-center rounded-md bg-ink-100 px-[7px] text-caption font-medium text-ink-700">
      {children}
    </span>
  )
}

/** Tabla desktop (≥ md). */
export function ProductsTable({ items }: { items: ProductListItem[] }) {
  const navigate = useNavigate()

  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[860px] border-collapse">
        <thead>
          <tr className="border-b border-border">
            <th className={th}>Producto</th>
            <th className={th}>Categoría</th>
            <th className={th}>Variantes</th>
            <th className={`${th} !text-right`}>Precio</th>
            <th className={`${th} !text-right`}>Stock total</th>
            <th className={th}>Estado</th>
            <th className={`${th} w-10`}>
              <span className="sr-only">Abrir</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((p) => (
            <Fragment key={p.id}>
            <tr
              onClick={() => navigate(`/productos/${p.id}`)}
              className={`group cursor-pointer transition-colors duration-fast hover:bg-ink-50 ${p.shortageVariants ? '' : 'border-b border-ink-100'}`}
            >
              <td className="px-4 py-3.5">
                <Link to={`/productos/${p.id}`} className="block" onClick={(e) => e.stopPropagation()}>
                  <p className="text-body-sm font-semibold text-text">{p.name}</p>
                  <p className="font-mono text-[11.5px] text-text-muted">#{p.id}</p>
                </Link>
              </td>
              <td className="px-4 py-3.5 text-body-sm text-ink-600">{p.category}</td>
              <td className="px-4 py-3.5">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-body-sm font-semibold tabular-nums">{p.variantCount}</span>
                  {p.attributeSummary.map((a) => (
                    <AttributeChip key={a}>{a}</AttributeChip>
                  ))}
                </div>
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 text-right text-body-sm font-semibold tabular-nums">{formatPriceFrom(p.price, p.maxPrice)}</td>
              <td className="px-4 py-3.5 text-right text-body-sm font-bold tabular-nums">{p.totalStock} u.</td>
              <td className="px-4 py-3.5">
                {p.stockStatus === 'ok' && p.outOfStockCount > 0 ? (
                  <Badge tone="warning" dot>
                    {p.outOfStockCount} sin stock
                  </Badge>
                ) : (
                  !(p.shortageVariants && p.stockStatus === 'ok') && <StockBadge status={p.stockStatus} />
                )}
              </td>
              <td className="px-4 py-3.5">
                <Link
                  to={`/productos/${p.id}`}
                  aria-label={`Ver ${p.name}`}
                  onClick={(e) => e.stopPropagation()}
                  className="flex text-text-muted transition-colors duration-fast group-hover:text-primary-700"
                >
                  <ChevronRight className="h-[18px] w-[18px] motion-safe:transition-transform motion-safe:duration-fast motion-safe:group-hover:translate-x-[3px]" aria-hidden />
                </Link>
              </td>
            </tr>
            {p.shortageVariants && (
              <tr className="border-b border-ink-100">
                <td colSpan={7} className="px-4 pb-3.5">
                  <div className="max-w-[420px]">
                    <ShortageVariants variants={p.shortageVariants} />
                  </div>
                </td>
              </tr>
            )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
