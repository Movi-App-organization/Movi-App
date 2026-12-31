import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Switch'
import { usePushNotifications } from '../../hooks/usePushNotifications'
import { getErrorMessage } from '../../lib/errorMessage'
import { ActivateModal } from './ActivateModal'
import { NotificationItems } from './NotificationItems'
import type { PushState } from './push'

const ITEMS = [
  { title: 'Cada venta', detail: 'Una venta nueva pendiente o finalizada, con el total y si está cobrada.' },
  { title: 'Ventas de hoy', detail: 'Resumen todos los días a las 21:00.' },
  { title: 'Deudas', detail: 'Lo que te deben clientes y lo que debés a proveedores, a las 09:00.' },
  { title: 'Stock bajo', detail: 'Al momento en que un talle o color llega al umbral o a 0.' },
]

const LABEL: Record<PushState, string> = {
  on: 'Activadas',
  off: 'Desactivadas',
  blocked: 'No disponible',
  'ios-not-installed': 'No disponible',
  unavailable: 'No disponible',
  unsupported: 'No disponible',
}

const MESSAGE: Record<PushState, string> = {
  on: 'Este dispositivo recibe los avisos. Para dejar de recibirlos, desactivalas acá o cerrá sesión.',
  off: 'Desactivadas: este dispositivo no recibe avisos. Al activarlas, el navegador te va a pedir permiso.',
  blocked:
    'Las notificaciones están bloqueadas para este sitio en el navegador. Habilitalas desde los ajustes del sitio (candado junto a la dirección) y volvé a esta pantalla.',
  'ios-not-installed':
    'En iPhone primero hay que instalar la app: tocá Compartir y elegí Agregar a inicio. Después abrila desde el ícono y activá las notificaciones acá.',
  unavailable: 'Las notificaciones todavía no están disponibles.',
  unsupported: 'Este navegador no admite notificaciones.',
}

export function NotificationsSection() {
  const { state, publicKey, loadError, reload, enable, disable } = usePushNotifications()
  const [modal, setModal] = useState<'closed' | 'ask' | 'done'>('closed')
  const pending = enable.isPending || disable.isPending

  function confirm() {
    if (!publicKey) return
    enable.mutate(publicKey, {
      // Permiso denegado o descartado: se cierra y el switch muestra cómo quedó.
      onSuccess: (permission) => setModal(permission === 'granted' ? 'done' : 'closed'),
    })
  }

  return (
    <Card className="flex flex-col gap-4 p-4 md:p-6">
      <h2 className="text-base font-bold text-text">Notificaciones</h2>
      <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between md:gap-8">
        <div className="max-w-[520px]">
          <p className="text-[15px] font-semibold text-text">Avisos en este dispositivo</p>
          <p className="mt-1 text-[13.5px] leading-normal text-text-muted">
            Solo los recibe el administrador. Cada teléfono o computadora se activa por separado.
          </p>
        </div>
        <Switch
          aria-label="Notificaciones en este dispositivo"
          className="self-start md:self-auto"
          checked={state === 'on'}
          label={state ? LABEL[state] : loadError ? 'No disponible' : 'Cargando…'}
          disabled={pending || (state !== 'on' && state !== 'off')}
          onClick={() => {
            enable.reset()
            disable.reset()
            if (state === 'on') disable.mutate()
            else setModal('ask')
          }}
        />
      </div>
      {state === 'on' && <NotificationItems items={ITEMS} />}
      {state && (
        <p role="status" className="rounded-control bg-ink-50 px-3.5 py-3 text-[13.5px] leading-normal text-ink-700">
          {MESSAGE[state]}
        </p>
      )}
      {!state && loadError && (
        <div className="flex items-center justify-between gap-3">
          <p role="alert" className="text-body-sm font-semibold text-danger-700">{getErrorMessage(loadError)}</p>
          <Button variant="secondary" onClick={() => void reload()}>Reintentar</Button>
        </div>
      )}
      {disable.isError && (
        <p role="alert" className="text-body-sm font-semibold text-danger-700">{getErrorMessage(disable.error)}</p>
      )}
      {modal !== 'closed' && (
        <ActivateModal
          done={modal === 'done'}
          pending={enable.isPending}
          error={enable.isError ? getErrorMessage(enable.error) : null}
          onConfirm={confirm}
          onClose={() => setModal('closed')}
        />
      )}
    </Card>
  )
}
