import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { Reveal } from '../../components/ui/Reveal'
import { Skeleton } from '../../components/ui/Skeleton'

/** Lista del Inicio: título, "Ver todas" y 4 estados (cargando, error, vacío, datos). */
export function SectionCard({
  id,
  index,
  title,
  count,
  linkTo,
  state,
  empty,
  onRetry,
  footer,
  children,
}: {
  id: string
  index: number
  title: string
  count?: number
  linkTo: string
  state: 'loading' | 'error' | 'empty' | 'data'
  onRetry?: () => void
  footer?: string
  empty: { icon: LucideIcon; title: string; description: string }
  children: ReactNode
}) {
  const EmptyIcon = empty.icon
  return (
    <Reveal as="section" index={index} aria-labelledby={id}>
      <Card className="overflow-hidden" data-list={id}>
        <div className="flex items-center justify-between px-3.5 py-3 md:border-b md:border-ink-100 md:px-5 md:py-[18px]">
          <h2 id={id} className="text-[15px] font-bold text-text md:text-h2 md:!text-base">
            {title}
            {count !== undefined && state === 'data' && (
              <span className="ml-1 text-[12.5px] font-semibold text-text-muted tabular-nums md:ml-1.5 md:text-body-sm">
                {count}
              </span>
            )}
          </h2>
          <Link
            to={linkTo}
            className="link-ghost inline-flex h-8 items-center gap-1 rounded-control px-2.5 text-body-sm font-semibold text-primary-700"
          >
            Ver todas
            <ChevronRight className="arrow hidden h-3.5 w-3.5 md:block" strokeWidth={2.2} aria-hidden />
          </Link>
        </div>

        {state === 'loading' && (
          <div className="flex flex-col gap-3 border-t border-ink-100 px-3.5 py-3 md:px-5" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        )}
        {state === 'error' && onRetry && (
          <div className="border-t border-ink-100">
            <ErrorState onRetry={onRetry} />
          </div>
        )}
        {state === 'empty' && (
          <div className="flex flex-col items-center gap-1.5 border-t border-ink-100 px-5 py-6 text-center md:py-9">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink-100 text-text-muted md:h-12 md:w-12 md:rounded-card">
              <EmptyIcon className="h-[22px] w-[22px] md:h-6 md:w-6" aria-hidden />
            </span>
            <p className="text-[14.5px] font-bold text-text md:text-body">{empty.title}</p>
            <p className="max-w-[250px] text-[13px] leading-[1.45] text-text-muted md:max-w-none md:text-body-sm">
              {empty.description}
            </p>
          </div>
        )}
        {state === 'data' && <div>{children}</div>}
        {state === 'data' && footer && (
          <p className="border-t border-ink-100 px-3.5 py-2.5 text-[12.5px] text-text-muted tabular-nums md:px-5">{footer}</p>
        )}
      </Card>
    </Reveal>
  )
}
