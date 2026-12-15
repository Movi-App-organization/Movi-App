import { useId } from 'react'
import type { ReactNode } from 'react'

type ControlProps = { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }

/** Label real + ayuda + error enlazados al control con aria-describedby. */
export function Field({
  label,
  required = false,
  hint,
  error,
  className = '',
  children,
}: {
  label: string
  required?: boolean
  hint?: string
  error?: string
  className?: string
  children: (props: ControlProps) => ReactNode
}) {
  const id = useId()
  const describedBy = [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ')
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-semibold text-ink-700 md:text-[13px]">
        {label}
        {required && (
          <span className="text-danger-700" aria-hidden>
            {' '}
            *
          </span>
        )}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy || undefined })}
      {hint && (
        <p id={`${id}-hint`} className="text-[13px] text-text-muted md:text-[12.5px]">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="text-[13px] text-danger-700 md:text-[12.5px]">
          {error}
        </p>
      )}
    </div>
  )
}
