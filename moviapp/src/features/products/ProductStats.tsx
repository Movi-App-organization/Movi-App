import { Card } from '../../components/ui/Card'
import type { ProductDetail } from '../../types/products'
import { formatMoney } from '../../utils/format'

function Stat({ label, shortLabel, value, small, className = '' }: {
  label: string
  shortLabel?: string
  value: string
  small?: boolean
  className?: string
}) {
  return (
    <Card className={`p-3 md:p-[18px] ${className}`}>
      <p className="text-caption text-text-muted md:text-body-sm">
        {shortLabel && <span className="md:hidden">{shortLabel}</span>}
        <span className={shortLabel ? 'hidden md:inline' : ''}>{label}</span>
      </p>
      <p
        className={`mt-0.5 font-extrabold tabular-nums text-text md:mt-1.5 md:text-[28px] ${
          small ? 'mt-1 text-[17px]' : 'text-[20px]'
        }`}
      >
        {value}
      </p>
    </Card>
  )
}

/** Mobile: 3 cuadros. Desktop: 4 (suma "Vendidas este mes"). */
export function ProductStats({ product: p }: { product: ProductDetail }) {
  return (
    <section aria-label="Resumen del producto" className="grid grid-cols-3 gap-2 md:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] md:gap-4">
      <Stat label="Stock total" shortLabel="Stock" value={`${p.totalStock} u.`} />
      <Stat label="Variantes" value={String(p.variantCount)} />
      <Stat label={p.maxPrice > p.price ? 'Precio desde' : 'Precio'} value={formatMoney(p.price)} small />
      <Stat label="Vendidas este mes" value={String(p.soldThisMonth)} className="hidden md:block" />
    </section>
  )
}
