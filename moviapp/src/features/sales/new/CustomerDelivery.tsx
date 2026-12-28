import { Check, Clock } from 'lucide-react'
import type { FieldErrors, UseFormRegister } from 'react-hook-form'
import { inputClass } from '../../../components/ui/fieldStyles'
import { useShake } from '../../stock/shared/useShake'
import type { DeliveryChoice } from './saleDraft'
import type { CustomerForm } from './saleMath'

function ShakeField({
  id,
  label,
  error,
  attempt,
  children,
}: {
  id: string
  label: string
  error?: string
  attempt: number
  children: React.ReactNode
}) {
  const ref = useShake<HTMLDivElement>(Boolean(error), attempt)
  return (
    <div ref={ref} className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-ink-700">
        {label}{' '}
        <span className="text-danger-700" aria-hidden>
          *
        </span>
      </label>
      {children}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-[13px] text-danger-700 md:text-[12.5px]">
          {error}
        </p>
      )}
    </div>
  )
}

/** Cliente (nombre y teléfono, obligatorios en toda venta) y entrega. */
export function CustomerDelivery({
  idPrefix,
  register,
  errors,
  attempt,
  delivery,
  onDelivery,
  units,
  showTitle,
}: {
  idPrefix: string
  register: UseFormRegister<CustomerForm>
  errors: FieldErrors<CustomerForm>
  attempt: number
  delivery: DeliveryChoice
  onDelivery: (d: DeliveryChoice) => void
  /** Unidades normales y por encargo del pedido. */
  units: { normal: number; backorder: number }
  showTitle: boolean
}) {
  const opt = (value: DeliveryChoice, label: string, Icon: typeof Check) => {
    const on = delivery === value
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => onDelivery(value)}
        className={`opt flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-center text-sm font-semibold ${
          on ? 'border-2 border-primary-600 bg-primary-50 text-primary-700' : 'border-border bg-surface text-ink-700 hover:border-primary-200'
        }`}
      >
        <Icon className="h-[18px] w-[18px]" aria-hidden />
        {label}
      </button>
    )
  }
  const { normal, backorder } = units
  const u = (n: number) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`
  const note =
    backorder === 0
      ? null
      : normal === 0
        ? 'Todo el pedido queda por encargo. Se entrega cuando llegue.'
        : delivery === 'pending'
          ? `Queda pendiente todo el pedido, con ${u(backorder)} por encargo.`
          : `Se lleva ${u(normal)} ahora. ${backorder} ${backorder === 1 ? 'queda' : 'quedan'} por encargo.`
  return (
    <div className="flex flex-col gap-3.5">
      {showTitle ? (
        <div>
          <h2 className="text-base font-bold text-text">Cliente y entrega</h2>
          <p className="text-[13px] text-text-muted">Toda venta lleva nombre y teléfono del cliente.</p>
        </div>
      ) : (
        <h2 className="text-base font-bold text-text">Cliente</h2>
      )}
      <div className="grid gap-3.5 md:grid-cols-2">
        <ShakeField id={`${idPrefix}-name`} label="Nombre" error={errors.name?.message} attempt={attempt}>
          <input
            id={`${idPrefix}-name`}
            autoComplete="off"
            placeholder="Ej.: Carla Ruiz"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${idPrefix}-name-err` : undefined}
            className={inputClass(Boolean(errors.name))}
            {...register('name')}
          />
        </ShakeField>
        <ShakeField id={`${idPrefix}-phone`} label="Teléfono" error={errors.phone?.message} attempt={attempt}>
          <input
            id={`${idPrefix}-phone`}
            inputMode="tel"
            autoComplete="off"
            placeholder="Ej.: 261 555 0182"
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? `${idPrefix}-phone-err` : undefined}
            className={inputClass(Boolean(errors.phone), 'tabular-nums')}
            {...register('phone')}
          />
        </ShakeField>
      </div>
      <div className="flex flex-col gap-1.5">
        <span id={`${idPrefix}-delivery`} className="text-[13px] font-semibold text-ink-700">
          Entrega
        </span>
        {(normal > 0 || backorder === 0) && (
          <div role="radiogroup" aria-labelledby={`${idPrefix}-delivery`} className="grid gap-2 md:grid-cols-2">
            {opt('delivered', 'Se lo lleva ahora', Check)}
            {opt('pending', 'Queda pendiente de entrega', Clock)}
          </div>
        )}
        {note && <p className="rounded-control border border-warning-200 bg-warning-50 px-3 py-2.5 text-[13px] text-warning-700">{note}</p>}
      </div>
    </div>
  )
}
