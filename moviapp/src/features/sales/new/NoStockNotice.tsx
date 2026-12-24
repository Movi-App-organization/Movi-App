import { Package, X } from 'lucide-react'
import { ROLES } from '../../../auth/types'
import { useAuth } from '../../../auth/useAuth'
import { ButtonLink } from '../../../components/ui/Button'

export const STOCK_RETURN_URL = '/ingreso?volver=venta'

/** Producto sin stock: no se agrega. Al admin le ofrece cargar el ingreso; la venta queda guardada para seguir. */
export function NoStockNotice({ name, onClose }: { name: string; onClose: () => void }) {
  const { session } = useAuth()
  const isAdmin = session?.role === ROLES.ADMIN
  return (
    <div role="alert" className="step-in flex flex-wrap items-center gap-3 rounded-card border border-warning-200 bg-warning-50 px-3.5 py-3 md:flex-nowrap md:px-4">
      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-control bg-warning-100 text-warning-700">
        <Package className="h-[18px] w-[18px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-bold text-warning-800">{name} no tiene stock</p>
        {isAdmin ? (
          <p className="hidden text-[13px] text-warning-700 md:block">
            Si lo tenés en el local, cargá el ingreso y la venta queda guardada para seguir.
          </p>
        ) : (
          <p className="text-[13px] text-warning-700">Pedile a un administrador que cargue el ingreso.</p>
        )}
      </div>
      {isAdmin && (
        <ButtonLink to={STOCK_RETURN_URL} variant="secondary" className="max-md:order-3 max-md:w-full max-md:basis-full">
          Cargar ingreso y volver a la venta
        </ButtonLink>
      )}
      <button
        type="button"
        aria-label="Cerrar aviso"
        onClick={onClose}
        className="del-btn flex h-10 w-10 flex-none items-center justify-center rounded-control text-warning-700 hover:bg-warning-100 max-md:order-2"
      >
        <X className="h-[18px] w-[18px]" aria-hidden />
      </button>
    </div>
  )
}

