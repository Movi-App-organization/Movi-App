import { ButtonLink } from '../../../components/ui/Button'
import { SuccessMark } from '../../products/form/SuccessMark'
import type { StockMovementResult } from '../../../types/stock'
import { formatDateTime } from '../../../utils/format'

// "Ver movimiento" lleva a /movimientos/:id, que no está conectado hasta la Fase 4.
// En la Fase 4 B se vuelve a mostrar: poner en true (ver progreso.md).
const SHOW_MOVEMENT_LINK = false

/** Confirmado: check animado, "Ingreso I-xxxx registrado", fecha, hora y unidades (y "Ver movimiento" desde la Fase 4). */
export function ConfirmedCard({
  noun,
  sign,
  result,
  compact = false,
}: {
  noun: 'Ingreso' | 'Egreso'
  sign: '+' | '−'
  result: StockMovementResult
  /** Mobile: tarjeta horizontal en el pie. */
  compact?: boolean
}) {
  const when = formatDateTime(result.createdAt)
  const detail = `${when} · ${sign}${result.units} ${result.units === 1 ? 'unidad' : 'unidades'}`
  const link = `/movimientos/${result.id}`

  if (compact) {
    return (
      <>
        <div role="status" className="flex items-center gap-3 rounded-xl border border-success-200 bg-success-50 px-3.5 py-3">
          <SuccessMark size={36} />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-success-800">
              {noun} {result.ref} registrado
            </p>
            <p className="text-[12.5px] tabular-nums text-success-700">{detail}</p>
          </div>
        </div>
        {SHOW_MOVEMENT_LINK && (
          <ButtonLink to={link} size="lg" className="w-full">
            Ver movimiento
          </ButtonLink>
        )}
      </>
    )
  }
  return (
    <div role="status" className="flex flex-col items-center gap-2.5 rounded-xl bg-success-50 p-[18px] text-center">
      <SuccessMark size={56} />
      <p className="font-bold text-success-800">
        {noun} {result.ref} registrado
      </p>
      <p className="text-[13px] tabular-nums text-success-700">{detail}</p>
      {SHOW_MOVEMENT_LINK && (
        <ButtonLink to={link} variant="secondary" size="sm" className="h-9">
          Ver movimiento
        </ButtonLink>
      )}
    </div>
  )
}
