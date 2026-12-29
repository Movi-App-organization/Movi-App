import { Plus, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { ROLES } from '../../auth/types'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { PlusButton } from '../../components/ui/PlusButton'
import { Skeleton } from '../../components/ui/Skeleton'
import { exportProducts } from '../../services/products-service'
import type { ProductFilters, ProductTotals } from '../../types/products'
import { ExportButton } from '../export/ExportButton'
import { ImportDialog } from './import/ImportDialog'

function summaryText(totals: ProductTotals | undefined) {
  if (!totals) return null
  if (totals.products === 0) return 'Todavía no hay productos cargados'
  return `${totals.products} productos · ${totals.variants} variantes · ${totals.units} unidades en stock`
}

export function ProductsHeader({ totals, filters }: { totals: ProductTotals | undefined; filters: ProductFilters }) {
  const download = () => exportProducts(filters)
  const summary = summaryText(totals)
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  const [importing, setImporting] = useState(false)
  return (
    <header className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-text md:text-[26px]">Productos</h1>
        {summary ? (
          <p className="mt-0.5 text-[12.5px] text-text-muted tabular-nums md:mt-1 md:text-body-sm">{summary}</p>
        ) : (
          <Skeleton className="mt-1.5 h-4 w-64 max-w-full" />
        )}
      </div>
      {/* Mobile: botón cuadrado con "+". Desktop: botón completo. */}
      {isAdmin && (
        <div className="flex shrink-0 gap-2">
          {/* El div oculta: en el propio Button, su "inline-flex" le gana a "hidden". */}
          <div className="hidden md:block">
            <Button
              variant="secondary"
              className="h-11 text-body-sm"
              icon={<Upload className="h-[18px] w-[18px]" aria-hidden />}
              onClick={() => setImporting(true)}
            >
              Importar
            </Button>
          </div>
          <button
            type="button"
            aria-label="Importar"
            onClick={() => setImporting(true)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100 md:hidden"
          >
            <Upload className="h-5 w-5" aria-hidden />
          </button>
          <div className="hidden md:block">
            <ExportButton label="Exportar" download={download} />
          </div>
          <div className="md:hidden">
            <ExportButton label="Exportar" look="icon" download={download} />
          </div>
          <PlusButton to="/productos/nuevo" className="hidden h-11 px-[18px] text-body-sm md:inline-flex">
            Registrar producto
          </PlusButton>
          <Link
            to="/productos/nuevo"
            aria-label="Registrar producto"
            className="plus-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 md:hidden"
          >
            <Plus className="plus-ic h-[22px] w-[22px]" strokeWidth={2.2} aria-hidden />
          </Link>
        </div>
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </header>
  )
}
