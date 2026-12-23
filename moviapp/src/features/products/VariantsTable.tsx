import { Badge } from '../../components/ui/Badge'
import type { ProductAttribute, ProductVariant } from '../../types/products'
import { formatMoney } from '../../utils/format'
import { getVariantStockStatus } from '../../utils/stock'

const th = 'bg-ink-50 px-4 py-[11px] text-left text-caption font-semibold uppercase tracking-[0.04em] text-text-muted whitespace-nowrap'

function stockBadge(stock: number) {
  const status = getVariantStockStatus(stock)
  return (
    <Badge tone={status === 'ok' ? 'success' : 'danger'}>{status === 'out' ? 'Sin stock' : `${stock} u.`}</Badge>
  )
}

export function VariantsTable({
  attributes,
  variants,
  className = '',
}: {
  attributes: ProductAttribute[]
  variants: ProductVariant[]
  className?: string
}) {
  // Al vendedor la API no le manda costos: sin columna.
  const showCost = variants.some((v) => v.cost !== undefined)
  const money = (n: number | undefined) => (n === undefined ? '—' : formatMoney(n))

  return (
    <section className={`overflow-hidden rounded-card border border-border bg-surface shadow-sh-1 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-ink-100 px-3.5 py-3 md:px-[18px] md:py-4">
        <h2 className="hidden text-base font-bold text-text md:block">Variantes</h2>
        {attributes.length > 0 && (
          <p className="text-body-sm text-text-muted">
            Atributos:{' '}
            {attributes.map((a, i) => (
              <span key={a.name}>
                {i > 0 && ' · '}
                <strong className="text-ink-700">{a.name}</strong> ({a.values.join(', ')})
              </span>
            ))}
          </p>
        )}
      </div>

      {variants.length === 0 ? (
        <p className="px-5 py-8 text-center text-body-sm text-text-muted">Este producto todavía no tiene variantes.</p>
      ) : (
        <>
          {/* Desktop */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border">
                  {attributes.map((a) => (
                    <th key={a.name} className={th}>
                      {a.name}
                    </th>
                  ))}
                  <th className={th}>Código</th>
                  {showCost && <th className={`${th} !text-right`}>Costo</th>}
                  <th className={`${th} !text-right`}>Precio</th>
                  <th className={`${th} !text-right`}>Stock</th>
                </tr>
              </thead>
              <tbody>
                {variants.map((v) => (
                  <tr key={v.id} className="border-b border-ink-100 transition-colors duration-fast last:border-b-0 hover:bg-ink-50">
                    {attributes.map((a, i) => (
                      <td key={a.name} className={`px-4 py-3 text-body-sm ${i === 0 ? 'font-semibold' : ''}`}>
                        {v.values[a.name]}
                      </td>
                    ))}
                    <td className="px-4 py-3 font-mono text-[12.5px]">{v.code}</td>
                    {showCost && <td className="px-4 py-3 text-right text-body-sm tabular-nums">{money(v.cost)}</td>}
                    <td className="px-4 py-3 text-right text-body-sm tabular-nums">{formatMoney(v.price)}</td>
                    <td className="px-4 py-3 text-right">{stockBadge(v.stock)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile */}
          <ul className="md:hidden">
            {variants.map((v) => (
              <li key={v.id} className="flex items-center gap-3 border-b border-ink-100 px-3.5 py-[11px] last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-semibold text-text">
                    {attributes.map((a) => v.values[a.name]).join(' · ')}
                  </p>
                  <p className="font-mono text-[11.5px] text-text-muted">
                    {v.code}
                    {showCost && ` · Costo ${money(v.cost)}`}
                  </p>
                </div>
                {stockBadge(v.stock)}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
