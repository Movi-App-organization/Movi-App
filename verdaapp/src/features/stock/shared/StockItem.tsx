import { AlertCircle, Minus, Plus, X } from 'lucide-react'
import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { StockLine } from '../../../types/stock'
import { lineName, MAX_QTY } from './stockLines'
import { useShake } from './useShake'

/**
 * Ítem de la lista de Ingreso/Egreso: nombre, código, stepper −/+ (mínimo 1, el número también
 * se puede escribir) y botón quitar. Mobile: tarjeta; desktop: fila.
 */
export function StockItem({
  line,
  meta,
  error,
  flash = false,
  animateIn = false,
  readOnly = false,
  onQuantity,
  onRemove,
  extra,
}: {
  line: StockLine
  /** "Stock: antes → después" (ingreso) o "Disponible N" (egreso). */
  meta: ReactNode
  /** Cantidad inválida (egreso: supera el disponible): fila roja con sacudida. */
  error?: string
  flash?: boolean
  animateIn?: boolean
  readOnly?: boolean
  onQuantity: (n: number) => void
  onRemove: () => void
  /** Fila extra debajo (ingreso: costo y subtotal). */
  extra?: ReactNode
}) {
  const uid = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? String(line.quantity)
  const stepRef = useShake<HTMLDivElement>(Boolean(error), line.quantity)
  const name = lineName(line)

  const commit = () => {
    if (draft !== null) {
      const n = Number(draft)
      onQuantity(Number.isInteger(n) && n >= 1 ? n : 1)
    }
    setDraft(null)
  }

  const stepBtn =
    'step-btn flex h-[34px] w-[34px] items-center justify-center rounded-control text-ink-700 hover:bg-ink-100 disabled:cursor-not-allowed disabled:opacity-40 md:h-[34px] md:w-[34px] max-md:h-10 max-md:w-10'

  return (
    <li
      className={`flex flex-col gap-2.5 rounded-card border p-3 md:flex-row md:flex-wrap md:items-center md:gap-3.5 md:rounded-none md:border-0 md:border-b md:border-ink-100 md:px-[18px] md:py-3 md:last:border-b-0 ${
        error ? 'border-danger-200 bg-danger-50/60' : 'border-border bg-surface'
      } ${animateIn ? `item-in ${flash ? 'item-flash' : ''}` : ''}`}
    >
      <div className="flex items-start justify-between gap-2.5 md:contents">
        <div className="min-w-0 md:flex-1">
          <p className="text-[14.5px] font-semibold text-text md:text-sm">
            {name}
            {line.isNew && (
              <span className="ml-1.5 rounded-pill bg-success-50 px-2 py-0.5 text-[11px] font-bold text-success-700">
                NUEVO
              </span>
            )}
          </p>
          <p className="break-all font-mono text-[12px] text-text-muted">{line.code}</p>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Quitar ${name}`}
            className="del-btn flex h-10 w-10 flex-none items-center justify-center rounded-control text-danger-600 hover:bg-danger-50 md:order-last md:h-[34px] md:w-[34px] md:rounded-sm"
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between md:contents">
        <p className="text-[13px] tabular-nums text-text-muted md:w-[150px] md:text-right">{meta}</p>
        <div
          ref={stepRef}
          className={`inline-flex h-9 items-center rounded-control border bg-surface ${
            error ? 'border-danger-500 shadow-[0_0_0_3px_var(--color-danger-100)]' : 'border-border'
          }`}
        >
          <button
            type="button"
            aria-label={`Restar ${name}`}
            disabled={readOnly || line.quantity <= 1}
            onClick={() => onQuantity(line.quantity - 1)}
            className={stepBtn}
          >
            <Minus className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />
          </button>
          <input
            inputMode="numeric"
            aria-label={`Cantidad de ${name}`}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${uid}-err` : undefined}
            value={shown}
            readOnly={readOnly}
            maxLength={String(MAX_QTY).length}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '')
              setDraft(digits)
              const n = Number(digits)
              if (digits && n >= 1) onQuantity(n)
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit()
              }
            }}
            className={`h-[34px] w-12 border-0 bg-transparent text-center text-base font-bold tabular-nums focus:outline-none md:text-body ${
              error ? 'text-danger-700' : 'text-text'
            }`}
          />
          <button
            type="button"
            aria-label={`Sumar ${name}`}
            disabled={readOnly || line.quantity >= MAX_QTY}
            onClick={() => onQuantity(line.quantity + 1)}
            className={`${stepBtn} text-primary-600`}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />
          </button>
        </div>
      </div>

      {extra && <div className="md:order-last md:basis-full">{extra}</div>}

      {error && (
        <p
          id={`${uid}-err`}
          role="alert"
          className="flex items-center gap-1.5 text-[12.5px] text-danger-700 md:order-last md:basis-full"
        >
          <AlertCircle className="h-3.5 w-3.5 flex-none" aria-hidden />
          {error}
        </p>
      )}
    </li>
  )
}
