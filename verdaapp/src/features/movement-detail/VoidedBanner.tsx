import { Ban } from 'lucide-react'
import { ButtonLink } from '../../components/ui/Button'
import type { VoidInfo } from '../../types/movement-detail'
import { formatDateTimeMendoza } from '../../utils/dateRange'

export function VoidedBanner({ info, showTrashLink, animate = false }: { info: VoidInfo; showTrashLink: boolean; animate?: boolean }) {
  return (
    <div role="status" className={`${animate ? 'banner-in ' : ''}flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-warning-800 md:px-4 md:py-3.5`}>
      <Ban className="hidden h-[18px] w-[18px] shrink-0 md:block" aria-hidden />
      <div className="min-w-0 basis-full md:flex-1 md:basis-0">
        <p className="text-[13.5px] font-bold leading-[1.45] md:text-body-sm">Anulado · su efecto en el stock se revirtió</p>
        <p className="text-[13px] leading-[1.45] tabular-nums">
          Motivo: «{info.reason}» · {info.userName} · {formatDateTimeMendoza(info.at)}
        </p>
      </div>
      {showTrashLink && (
        <ButtonLink to="/papelera" variant="secondary" size="sm" className="shrink-0">
          Ver en Papelera
        </ButtonLink>
      )}
    </div>
  )
}
