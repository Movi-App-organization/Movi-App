import { PackageCheck } from 'lucide-react'
import { Link } from 'react-router'
import type { Dashboard } from '../../types/dashboard'
import { SectionCard } from './SectionCard'

export function StockShortageList({
  shortage,
  threshold,
  linkTo,
  isLoading,
  index,
}: {
  shortage: Dashboard['current']['stockShortage'] | null
  /** undefined si la configuración todavía no llegó: no se inventa. */
  threshold: number | undefined
  linkTo: string
  isLoading: boolean
  index: number
}) {
  const items = shortage?.items ?? []
  const shown = shortage ? `Mostrando ${items.length} de ${shortage.total}` : ''
  const units = threshold === undefined ? '' : ` · Umbral: ${threshold} ${threshold === 1 ? 'unidad' : 'unidades'} o menos`
  return (
    <SectionCard
      id="falta-stock-titulo"
      index={index}
      title="Falta stock"
      count={shortage?.total}
      linkTo={linkTo}
      state={isLoading ? 'loading' : items.length === 0 ? 'empty' : 'data'}
      footer={`${shown}${units}`}
      empty={{ icon: PackageCheck, title: 'Todo con stock', description: 'Las variantes en falta aparecen acá.' }}
    >
      {items.map((v) => (
        <Link
          key={v.variantId}
          to={`/productos/${v.productId}`}
          className="row-link flex items-center gap-2.5 border-t border-ink-100 px-3.5 py-2.5 md:px-5 md:py-[13px]"
        >
          <p className="min-w-0 flex-1 truncate text-body-sm font-semibold text-text">
            {v.productName} {v.label && <span className="font-medium text-text-muted">{v.label}</span>}
          </p>
          <span
            className={`shrink-0 text-caption font-semibold tabular-nums ${v.stock <= 0 ? 'text-danger-700' : 'text-warning-700'}`}
          >
            {v.stock <= 0 ? 'Sin stock' : `${v.stock} u.`}
          </span>
        </Link>
      ))}
    </SectionCard>
  )
}
