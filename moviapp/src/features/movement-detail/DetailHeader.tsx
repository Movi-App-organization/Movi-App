import { Ban, Check, ChevronLeft, CreditCard } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { STATUS_TONE } from '../movements/rowStatus'
import { TypeBadge } from '../movements/TypeBadge'
import type { MovementDetail } from '../../types/movement-detail'
import { formatLongWhen } from '../../utils/dateRange'
import { getDetailStatus } from './detailState'
import type { DetailPermissions } from './detailState'
import { RelatedLine } from './RelatedLine'
import { VoidNotice } from './VoidNotices'
import { voidLabels } from './voidEffect'

export type DetailActions = { onCharge: () => void; onDeliver: () => void; onVoid: () => void }

const DANGER_OUTLINE = '!border-danger-100 !text-danger-700 hover:!bg-danger-50'

export function StatusTag({ detail, className = '' }: { detail: MovementDetail; className?: string }) {
  const s = getDetailStatus(detail)
  return (
    <span className={`inline-flex h-6 items-center whitespace-nowrap rounded-pill px-2.5 text-caption font-semibold tabular-nums ${STATUS_TONE[s.tone]} ${className}`}>
      {s.label}
    </span>
  )
}

/** Encabezado desktop: ruta, badge, ID, estado, fecha · hora · usuario y acciones. */
export function DetailHeader({ detail, perms, actions }: { detail: MovementDetail; perms: DetailPermissions; actions: DetailActions }) {
  const voided = detail.status === 'voided'
  return (
    <div className="hidden flex-col gap-3.5 md:flex">
      <nav aria-label="Ruta" className="flex gap-1.5 text-[13px] text-text-muted">
        <Link to="/movimientos" className="font-medium text-primary-700 hover:underline">
          Movimientos
        </Link>
        <span aria-hidden>/</span>
        <span className="font-mono">{detail.ref}</span>
      </nav>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <TypeBadge type={detail.type} productActive={detail.productActive} />
            <h1 className={`font-mono text-2xl font-semibold tracking-[-0.01em] ${voided ? 'line-through' : ''}`}>{detail.ref}</h1>
            <StatusTag detail={detail} />
          </div>
          <p className="text-body-sm text-text-muted tabular-nums">
            {formatLongWhen(detail.createdAt)} · {detail.userName}
          </p>
          <RelatedLine detail={detail} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {perms.canCharge && (
            <Button icon={<CreditCard className="h-[18px] w-[18px]" aria-hidden />} onClick={actions.onCharge}>
              Registrar cobro
            </Button>
          )}
          {perms.canDeliver && (
            <Button variant="secondary" icon={<Check className="h-[18px] w-[18px]" aria-hidden />} onClick={actions.onDeliver}>
              Marcar entregada
            </Button>
          )}
          {perms.canVoid && (
            <Button variant="secondary" className={DANGER_OUTLINE} icon={<Ban className="h-[18px] w-[18px]" aria-hidden />} onClick={actions.onVoid}>
              {voidLabels(detail.type, detail.productActive).action}
            </Button>
          )}
          <VoidNotice block={perms.block} locked={perms.locked} className="max-w-[360px]" />
        </div>
      </header>
    </div>
  )
}

/** Barra superior mobile: volver · tipo + ID, y estado + fecha. */
export function MobileDetailBar({ title, code, voided, detail }: { title: string; code: string; voided: boolean; detail?: MovementDetail }) {
  return (
    <header className="sticky top-0 z-20 flex flex-col gap-2 border-b border-border bg-surface px-4 pb-3 pt-2 md:hidden">
      <div className="-ml-2.5 flex items-center gap-1">
        <Link to="/movimientos" aria-label="Volver" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100">
          <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
        </Link>
        <p className="flex-1 text-[17px] font-bold">
          {title} <span className={`font-mono text-[15px] ${voided ? 'line-through' : ''}`}>{code}</span>
        </p>
      </div>
      {detail && (
        <div className="flex flex-wrap items-center gap-2">
          <StatusTag detail={detail} />
          <span className="text-[12.5px] text-text-muted tabular-nums">
            {formatLongWhen(detail.createdAt)} · {detail.userName}
          </span>
        </div>
      )}
    </header>
  )
}

/** Footer mobile: "Marcar entregada" y "Registrar cobro", y "Anular" en rojo debajo (solo admin). */
export function MobileActionBar({ detail, perms, actions }: { detail: MovementDetail; perms: DetailPermissions; actions: DetailActions }) {
  const pay = perms.canCharge || perms.canDeliver
  if (!pay && !perms.canVoid) return null
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {pay && (
        <div className="flex gap-2 px-4 pb-1 pt-3">
          {perms.canDeliver && (
            <Button variant="secondary" size="lg" className="h-[52px] flex-1 whitespace-nowrap px-3 text-[15px]" onClick={actions.onDeliver}>
              Marcar entregada
            </Button>
          )}
          {perms.canCharge && (
            <Button size="lg" className="h-[52px] flex-1 whitespace-nowrap px-3 text-[15px]" onClick={actions.onCharge}>
              Registrar cobro
            </Button>
          )}
        </div>
      )}
      {perms.canVoid && (
        <div className="flex justify-center px-4 pb-2 pt-1">
          <button
            type="button"
            onClick={actions.onVoid}
            className="h-11 rounded-xl px-4 text-body font-semibold text-danger-700 transition-[background-color,transform] duration-fast active:scale-95 active:bg-danger-50"
          >
            {voidLabels(detail.type, detail.productActive).action}
          </button>
        </div>
      )}
    </div>
  )
}
