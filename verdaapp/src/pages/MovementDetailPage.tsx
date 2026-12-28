import { SearchX } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { ROLES } from '../auth/types'
import { ButtonLink } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Reveal } from '../components/ui/Reveal'
import { Skeleton } from '../components/ui/Skeleton'
import { renderContent } from '../features/movement-detail/content'
import { DeliverDialog } from '../features/movement-detail/DeliverDialog'
import { getPermissions } from '../features/movement-detail/detailState'
import type { VoidBlock } from '../features/movement-detail/detailState'
import { DetailHeader, MobileActionBar, MobileDetailBar } from '../features/movement-detail/DetailHeader'
import { PaymentDialog } from '../features/movement-detail/PaymentDialog'
import { VoidDialog } from '../features/movement-detail/VoidDialog'
import { VoidedBanner } from '../features/movement-detail/VoidedBanner'
import { VoidNotice } from '../features/movement-detail/VoidNotices'
import { getTypeMeta } from '../utils/movements'
import { useMovement } from '../hooks/useMovement'

type Dialog = 'pay' | 'deliver' | 'void' | null

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-3.5 px-4 py-3.5 md:gap-5 md:p-0" aria-busy="true" aria-label="Cargando movimiento">
      <Skeleton className="hidden h-4 w-44 md:block" />
      <Skeleton className="h-9 w-80 max-w-full" />
      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <Skeleton className="h-72 md:flex-[3]" />
        <div className="flex flex-col gap-4 md:flex-1">
          <Skeleton className="h-40" />
          <Skeleton className="h-32" />
        </div>
      </div>
    </div>
  )
}

/** Barra de volver para los estados sin datos (en mobile no hay otra barra superior). */
function BackBar() {
  return <MobileDetailBar title="Movimiento" code="" voided={false} />
}

export function MovementDetailPage() {
  const { id } = useParams()
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  const { data, isLoading, error, notFound, refetch } = useMovement(id)
  const [dialog, setDialog] = useState<Dialog>(null)
  // Conflicto que respondió la API (409) y que el detalle todavía no refleja.
  // Se anuló en esta visita: el aviso entra animado (al abrir un movimiento ya anulado, no).
  const [justVoided, setJustVoided] = useState(false)
  const [conflict, setConflict] = useState<VoidBlock | null>(null)
  const close = () => setDialog(null)
  const refetchDetail = async () => (await refetch()).data ?? null

  if (isLoading) {
    return (
      <>
        <BackBar />
        <DetailSkeleton />
      </>
    )
  }

  if (error) {
    return (
      <>
        <BackBar />
        <Card className="m-4 md:m-0">
          <ErrorState onRetry={refetch} />
        </Card>
      </>
    )
  }

  if (notFound || !data) {
    return (
      <>
        <BackBar />
        <EmptyState
          icon={SearchX}
          title="Movimiento no encontrado"
          description="El movimiento no existe o no tenés acceso."
          action={
            <ButtonLink to="/movimientos" variant="secondary" className="mt-2">
              Volver a Movimientos
            </ButtonLink>
          }
        />
      </>
    )
  }

  const d = data
  const voided = d.status === 'voided'
  const perms = getPermissions(d, isAdmin, conflict)
  const hasFooter = perms.canCharge || perms.canDeliver || perms.canVoid
  const actions = { onCharge: () => setDialog('pay'), onDeliver: () => setDialog('deliver'), onVoid: () => setDialog('void') }

  return (
    <div className="flex flex-col md:gap-[18px]">
      <MobileDetailBar title={getTypeMeta(d.type, d.productActive).label} code={d.ref} voided={voided} detail={d} />
      <Reveal index={0}>
        <DetailHeader detail={d} perms={perms} actions={actions} />
      </Reveal>

      <div className={`flex flex-col gap-3 px-4 pt-3.5 md:gap-[18px] md:p-0 ${hasFooter ? 'pb-48' : 'pb-8'} md:pb-0`}>
        {voided && d.voidInfo && <VoidedBanner info={d.voidInfo} showTrashLink={isAdmin} animate={justVoided} />}
        <VoidNotice block={perms.block} locked={perms.locked} className="md:hidden" />
        <Reveal index={1}>
          <div
            data-voided={voided}
            className="group void-fade"
          >
            {renderContent(d)}
          </div>
        </Reveal>
      </div>

      <MobileActionBar detail={d} perms={perms} actions={actions} />

      {dialog === 'pay' && d.type === 'sale' && <PaymentDialog detail={d} refetch={refetchDetail} onClose={close} />}
      {dialog === 'deliver' && d.type === 'sale' && <DeliverDialog detail={d} refetch={refetchDetail} onClose={close} />}
      {dialog === 'void' && (
        <VoidDialog
          detail={d}
          onClose={close}
          onVoided={() => setJustVoided(true)}
          onBlocked={(block) => {
            setConflict(block)
            void refetch()
          }}
        />
      )}
    </div>
  )
}
