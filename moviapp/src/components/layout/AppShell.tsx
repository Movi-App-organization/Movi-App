import { Outlet, useMatch } from 'react-router'
import { envResult } from '../../config/env'
import { BottomNav } from './BottomNav'
import { MobileHeader } from './MobileHeader'
import { Sidebar } from './Sidebar'

export function AppShell() {
  const businessName = envResult.ok ? envResult.env.businessName : 'Movi'
  const businessLogo = envResult.ok ? envResult.env.businessLogo : undefined

  // El detalle de producto trae su propia barra superior en mobile (volver · nombre · editar).
  const productMatch = useMatch('/productos/:id')
  // Registrar y Editar son pantallas de foco: barra propia arriba, footer propio y sin barra inferior en mobile.
  const isCreate = useMatch('/productos/nuevo') !== null
  const isEdit = useMatch('/productos/:id/editar') !== null
  const isStockIn = useMatch('/ingreso') !== null
  const isStockOut = useMatch('/egreso') !== null
  const isSale = useMatch('/ventas/nueva') !== null
  const isReturn = useMatch('/devoluciones') !== null
  // El detalle trae su propia barra superior y su footer de acciones.
  const isMovementDetail = useMatch('/movimientos/:id') !== null
  const isStock = isStockIn || isStockOut
  const isSettings = useMatch('/configuracion') !== null
  const focusMode = isCreate || isEdit || isStock || isSale || isReturn || isMovementDetail || isSettings
  const ownHeader = focusMode || (productMatch !== null && productMatch.params.id !== 'nuevo')

  return (
    <div className="flex min-h-dvh bg-app">
      <Sidebar businessName={businessName} businessLogo={businessLogo} />

      <div className="flex min-w-0 flex-1 flex-col">
        {!ownHeader && <MobileHeader businessName={businessName} businessLogo={businessLogo} />}

        <main
          className={`w-full max-w-[1240px] flex-1 md:px-9 md:pb-10 md:pt-7 ${focusMode ? 'p-0' : 'p-4 pb-32'}`}
        >
          <Outlet />
        </main>
      </div>

      {!focusMode && <BottomNav />}
    </div>
  )
}
