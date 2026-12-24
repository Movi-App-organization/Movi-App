import { ButtonLink } from '../../../components/ui/Button'
import { SuccessMark } from '../../products/form/SuccessMark'
import type { StockMovementResult } from '../../../types/stock'
import { formatDateTime } from '../../../utils/format'

// "Ver movimiento" lleva a /movimientos/:id (conectado a la API desde la Fase 4).
const SHOW_MOVEMENT_LINK = true

/** Confirmado: check animado, "Compra C-xxxx registrada", fecha, hora y unidades (y "Ver movimiento" desde la Fase 4). */
export function ConfirmedCard({
  noun,
  sign,
  result,
  compact = false,
}: {
  noun: 'Compra' | 'Egreso'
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
              {noun} {result.ref} {noun === 'Compra' ? 'registrada' : 'registrado'}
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
        {noun} {result.ref} {noun === 'Compra' ? 'registrada' : 'registrado'}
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
