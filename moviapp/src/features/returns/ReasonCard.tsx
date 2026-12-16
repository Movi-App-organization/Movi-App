import { useId } from 'react'
import type { FieldErrors, UseFormRegister, UseFormSetValue } from 'react-hook-form'
import { RETURN_REASONS } from '../../types/returns'
import { useShake } from '../stock/shared/useShake'
import type { ReasonForm } from './returnMath'

/** Motivo (chips) y detalle. Con "Otro" el detalle es obligatorio. */
export function ReasonCard({
  reason,
  errors,
  attempt,
  register,
  setValue,
}: {
  reason: string
  errors: FieldErrors<ReasonForm>
  attempt: number
  register: UseFormRegister<ReasonForm>
  setValue: UseFormSetValue<ReasonForm>
}) {
  const uid = useId()
  const required = reason === 'Otro'
  const error = errors.reason?.message ?? errors.detail?.message
  const ref = useShake<HTMLParagraphElement>(Boolean(error), attempt)
  return (
    <section aria-label="Motivo" className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-3.5 shadow-sh-1 md:rounded-card md:p-5">
      <h2 className="text-base font-bold text-text">
        Motivo{' '}
        <span className="text-danger-700" aria-hidden>
          *
        </span>
        <span className="sr-only">(obligatorio)</span>
      </h2>
      <div role="radiogroup" aria-label="Motivo" className="flex flex-wrap gap-2">
        {RETURN_REASONS.map((r) => {
          const on = r === reason
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setValue('reason', r, { shouldValidate: Boolean(error) })}
              className={`chip h-9 rounded-pill border px-3.5 text-[13px] font-semibold transition-[background-color,border-color,color] duration-fast ${
                on ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-border bg-surface text-ink-700 hover:border-primary-200'
              }`}
            >
              {r}
            </button>
          )
        })}
      </div>
      <label htmlFor={`${uid}-det`} className="text-[13px] font-semibold text-ink-700">
        Detalle{' '}
        {required ? (
          <span className="text-danger-700" aria-hidden>
            *
          </span>
        ) : (
          <span className="font-normal text-text-muted">(opcional)</span>
        )}
      </label>
      <textarea
        id={`${uid}-det`}
        rows={2}
        aria-invalid={Boolean(errors.detail)}
        aria-required={required}
        placeholder="Ej.: le queda chico, pidió un talle más"
        className={`min-h-16 w-full resize-y rounded-xl border bg-surface px-3 py-2.5 text-base text-text transition-[border-color,box-shadow] duration-fast placeholder:text-text-muted focus:outline-none md:rounded-control md:text-body-sm ${
          errors.detail ? 'border-danger-500 shadow-[0_0_0_3px_var(--color-danger-100)]' : 'border-border hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)]'
        }`}
        {...register('detail')}
      />
      {error && (
        <p ref={ref} role="alert" className="text-[13px] text-danger-700 md:text-[12.5px]">
          {error}
        </p>
      )}
    </section>
  )
}
