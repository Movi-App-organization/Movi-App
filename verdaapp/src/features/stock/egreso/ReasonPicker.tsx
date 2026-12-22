import { useId } from 'react'
import { Reveal } from '../../../components/ui/Reveal'
import { inputClass } from '../../../components/ui/fieldStyles'
import { detailLimit, REASONS } from './stockOut'
import type { Reason } from './stockOut'

export function ReasonPicker({
  reason,
  detail,
  disabled,
  onReason,
  onDetail,
}: {
  reason: Reason | ''
  detail: string
  disabled: boolean
  onReason: (r: Reason) => void
  onDetail: (v: string) => void
}) {
  const uid = useId()
  const limit = detailLimit(reason)
  const tooLong = detail.trim().length > limit
  return (
    <Reveal index={3} className="rounded-[14px] border border-border bg-surface p-3.5 shadow-sh-1 md:rounded-card md:p-5">
      <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="float-left mb-3 w-full p-0 text-[15px] font-bold text-text">
          Motivo{' '}
          <span className="text-danger-700" aria-hidden>
            *
          </span>
          <span className="sr-only">(obligatorio)</span>
        </legend>
        <div className="clear-both grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-2.5">
          {REASONS.map((r) => {
            const on = r === reason
            return (
              <label
                key={r}
                className={`opt flex cursor-pointer items-center gap-2.5 rounded-xl border p-3.5 text-sm font-semibold focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-focus-ring max-md:justify-center ${
                  on ? 'border-2 border-primary-600 bg-primary-50 text-primary-700' : 'border-border bg-surface text-ink-700 hover:border-primary-200'
                }`}
              >
                <input
                  type="radio"
                  name={`${uid}-reason`}
                  checked={on}
                  onChange={() => onReason(r)}
                  className="m-0 h-4 w-4 accent-primary-600 max-md:sr-only"
                />
                {r}
              </label>
            )
          })}
        </div>
        <div className="mt-1 flex flex-col gap-1.5">
          <label htmlFor={`${uid}-det`} className="text-sm font-semibold text-ink-700 md:text-[13px]">
            Detalle (opcional)
          </label>
          <input
            id={`${uid}-det`}
            value={detail}
            onChange={(e) => onDetail(e.target.value)}
            placeholder="Ej.: se descosieron en el probador"
            autoComplete="off"
            aria-invalid={tooLong}
            aria-describedby={tooLong ? `${uid}-det-err` : undefined}
            className={inputClass(tooLong)}
          />
          {tooLong && (
            <p id={`${uid}-det-err`} role="alert" className="text-[13px] text-danger-700 md:text-[12.5px]">
              El detalle admite hasta {limit} caracteres con este motivo.
            </p>
          )}
        </div>
      </fieldset>
    </Reveal>
  )
}
