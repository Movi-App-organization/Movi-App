import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Skeleton } from '../../components/ui/Skeleton'

export type Stat = { label: string; value: string; note?: string; to: string; highlight?: boolean }

/** Una sección de tarjetas con número. `stats = null` mientras carga. */
export function StatSection({ id, title, stats, count, cols }: { id: string; title: string; stats: Stat[] | null; count: number; cols: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5" aria-busy={stats === null}>
      <h2 id={id} className="text-[15px] font-bold text-text md:text-base">
        {title}
      </h2>
      <div className={`grid grid-cols-2 gap-2 md:gap-3 ${cols}`}>
        {stats
          ? stats.map((s) => (
              <Link
                key={s.label}
                to={s.to}
                data-card={s.label}
                className={`lift flex min-h-[92px] flex-col gap-0.5 rounded-card border px-3 py-2.5 shadow-sh-1 md:gap-1.5 md:p-4 ${
                  s.highlight ? 'border-primary-600 bg-primary-600 text-on-action' : 'border-border bg-surface text-text'
                }`}
              >
                <span className="flex items-center justify-between gap-1">
                  <span className="text-caption font-medium opacity-75 md:text-body-sm">{s.label}</span>
                  <ChevronRight className="arrow h-3.5 w-3.5 shrink-0 opacity-75 md:h-4 md:w-4" aria-hidden />
                </span>
                <span className="text-[20px] font-extrabold tracking-[-0.02em] tabular-nums md:text-[26px]">{s.value}</span>
                {s.note && <span className="text-[11.5px] opacity-75 md:text-[12.5px]">{s.note}</span>}
              </Link>
            ))
          : Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-[92px] rounded-card md:h-[108px]" />)}
      </div>
    </section>
  )
}
