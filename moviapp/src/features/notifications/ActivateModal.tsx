import { Bell } from 'lucide-react'
import { useId } from 'react'
import { Button } from '../../components/ui/Button'
import { DialogShell } from '../../components/ui/DialogShell'
import { SuccessMark } from '../products/form/SuccessMark'
import { NotificationItems } from './NotificationItems'

const ITEMS = [
  { title: 'Cada venta', detail: 'Una venta nueva pendiente o finalizada, con el total y si está cobrada.' },
  { title: 'Ventas de hoy', detail: 'Un resumen a las 21:00.' },
  { title: 'Deudas', detail: 'Lo que te deben y lo que debés, a las 09:00.' },
  { title: 'Stock bajo', detail: 'Apenas un talle o color llega al umbral.' },
]

export function ActivateModal({
  done,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  done: boolean
  pending: boolean
  error: string | null
  onConfirm: () => void
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <DialogShell labelledBy={titleId} closeLabel="Cerrar" onClose={onClose} busy={pending} gap="gap-4">
      {done ? (
        <div className="flex flex-col items-center gap-3.5 text-center">
          <SuccessMark size={64} />
          <div>
            <p id={titleId} className="text-h2 font-bold text-text">Notificaciones activadas</p>
            <p role="status" className="mt-1.5 text-body-sm text-text-muted">Este dispositivo ya recibe los avisos del negocio.</p>
          </div>
          <Button variant="confirm" size="lg" className="w-full" onClick={onClose} autoFocus>Listo</Button>
        </div>
      ) : (
        <>
          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-primary-100 text-primary-700">
            <Bell className="h-6 w-6" aria-hidden />
          </span>
          <div>
            <p id={titleId} className="text-h2 font-bold text-text">¿Activar notificaciones en este dispositivo?</p>
            <p className="mt-1.5 text-body-sm text-text-muted">Te vamos a avisar de lo importante del negocio, sin tener la app abierta.</p>
          </div>
          <NotificationItems items={ITEMS} />
          <p className="rounded-control bg-ink-50 px-3.5 py-3 text-[13px] leading-normal text-ink-700">
            Después de tocar Activar, el navegador te pide permiso: elegí Permitir. Podés apagarlas cuando quieras desde
            Configuración.
          </p>
          {error && <p role="alert" className="text-body-sm font-semibold text-danger-700">{error}</p>}
          <div className="flex flex-col gap-1.5">
            <Button variant="confirm" size="lg" loading={pending} onClick={onConfirm} data-autofocus="">Activar notificaciones</Button>
            <Button variant="secondary" size="lg" disabled={pending} onClick={onClose}>Ahora no</Button>
          </div>
        </>
      )}
    </DialogShell>
  )
}
