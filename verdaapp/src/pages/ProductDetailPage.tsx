import { ArrowDownToLine, ChevronLeft, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ButtonLink } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ErrorState } from '../components/ui/ErrorState'
import { useAuth } from '../auth/useAuth'
import { ROLES } from '../auth/types'
import { Reveal } from '../components/ui/Reveal'
import { Skeleton } from '../components/ui/Skeleton'
import { StockBadge } from '../components/ui/Badge'
import { DeactivateProduct } from '../features/products/DeactivateProduct'
import { ProductNotFound } from '../features/products/ProductNotFound'
import { InactiveProductNotice } from '../features/products/InactiveProductNotice'
import { ProductHistory } from '../features/products/ProductHistory'
import { ProductStats } from '../features/products/ProductStats'
import { VariantsTable } from '../features/products/VariantsTable'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useProduct } from '../hooks/useProduct'
import { getErrorMessage } from '../lib/errorMessage'
import { formatDate } from '../utils/format'

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-4 md:gap-5" aria-busy="true">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-9 w-80 max-w-full" />
      <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className={`h-[68px] md:h-[92px] ${i === 3 ? 'hidden md:block' : ''}`} />
        ))}
      </div>
      <Skeleton className="h-64" />
    </div>
  )
}

export function ProductDetailPage() {
  const { id } = useParams()
  const { data, isLoading, error, notFound, refetch } = useProduct(id)
  const [tab, setTab] = useState<'variants' | 'history'>('variants')
  const { session } = useAuth()
  const desktop = useIsDesktop()
  // Editar, comprar y dar de baja: solo admin, y nunca un producto dado de baja.
  const isAdmin = session?.role === ROLES.ADMIN
  const canEdit = isAdmin && data?.active === true

  if (isLoading) return <DetailSkeleton />

  if (error) {
    return (
      <Card>
        <ErrorState description={getErrorMessage(error, 'Revisá tu conexión e intentá de nuevo.')} onRetry={refetch} />
      </Card>
    )
  }

  if (notFound || !data) {
    return <ProductNotFound />
  }

  const p = data
  const meta = [`Código #${p.id}`, p.category, p.createdAt && `creado el ${formatDate(p.createdAt)}`].filter(Boolean)

  return (
    <div className="-m-4 flex flex-col md:m-0">
      {/* Mobile: barra superior propia (volver · nombre · editar) */}
      <div className="flex h-[60px] items-center gap-1 border-b border-border bg-surface px-1.5 md:hidden">
        <Link to="/productos" aria-label="Volver" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700">
          <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
        </Link>
        <p className="flex-1 truncate text-base font-bold">{p.name}</p>
        {canEdit && (
          <Link to={`/productos/${p.id}/editar`} aria-label="Editar" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700">
            <Pencil className="h-5 w-5" aria-hidden />
          </Link>
        )}
      </div>

      <div className="flex flex-col gap-3.5 p-4 md:gap-5 md:p-0">
        <Reveal as="nav" index={0} aria-label="Ruta" className="hidden items-center gap-1.5 text-body-sm text-text-muted md:flex">
          <Link to="/productos" className="font-medium text-primary-700 hover:underline">
            Productos
          </Link>
          <span aria-hidden>/</span>
          <span>{p.name}</span>
        </Reveal>

        <Reveal as="header" index={1} className="flex flex-col gap-1.5 md:flex-row md:flex-wrap md:items-start md:justify-between md:gap-4">
          <div className="flex flex-col gap-1.5 md:gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="hidden text-[26px] font-bold tracking-[-0.02em] text-text md:block">{p.name}</h1>
              {p.active && p.totalStock === 0 && <StockBadge status="out" />}
            </div>
            <p className="text-[12.5px] text-text-muted md:text-body-sm">
              {meta.map((m, i) => (
                <span key={i}>
                  {i > 0 && ' · '}
                  {m}
                </span>
              ))}
            </p>
          </div>
          <div className="hidden gap-2 md:flex">
            {canEdit && (
              <ButtonLink to={`/productos/${p.id}/editar`} variant="secondary" icon={<Pencil className="h-[18px] w-[18px]" aria-hidden />}>
                Editar
              </ButtonLink>
            )}
            {canEdit && (
              <ButtonLink to={`/ingreso?producto=${p.id}`} variant="secondary" icon={<ArrowDownToLine className="h-[18px] w-[18px] text-success-700" aria-hidden />}>
                Cargar compra
              </ButtonLink>
            )}
            {canEdit && desktop && <DeactivateProduct product={p} />}
          </div>
        </Reveal>

        {!p.active && (
          <Reveal index={1}>
            <InactiveProductNotice product={p} isAdmin={isAdmin} />
          </Reveal>
        )}

        <Reveal index={2}>
          <ProductStats product={p} />
        </Reveal>

        {canEdit && (
          <ButtonLink
            to={`/ingreso?producto=${p.id}`}
            variant="secondary"
            icon={<ArrowDownToLine className="h-[18px] w-[18px] text-success-700" aria-hidden />}
            className="md:hidden"
          >
            Cargar compra
          </ButtonLink>
        )}

        {canEdit && !desktop && <DeactivateProduct product={p} />}

        {/* Mobile: tabs Variantes / Historial */}
        <div role="tablist" className="flex gap-1 rounded-xl bg-ink-100 p-1 md:hidden">
          {(['variants', 'history'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`h-9 flex-1 rounded-control text-body-sm font-semibold transition-colors duration-fast ${
                tab === t ? 'bg-surface text-text shadow-sh-1' : 'text-text-muted'
              }`}
            >
              {t === 'variants' ? 'Variantes' : 'Historial'}
            </button>
          ))}
        </div>

        <Reveal index={3} className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-start md:gap-6">
          <VariantsTable
            attributes={p.attributes}
            variants={p.variants}
            className={`min-w-0 md:block md:flex-[3_1_520px] ${tab === 'variants' ? '' : 'hidden'}`}
          />
          <ProductHistory
            productId={p.id}
            history={p.history}
            className={`min-w-0 md:flex md:flex-[2_1_340px] ${tab === 'history' ? '' : 'hidden'}`}
          />
        </Reveal>
      </div>
    </div>
  )
}
