import { useId } from 'react'
import type { InputHTMLAttributes } from 'react'

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string
  error?: string
}

export function Input({ label, error, id, className = '', ...props }: InputProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-body-sm font-medium text-text">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        className={`h-10 rounded-control border bg-field px-3 text-body text-text placeholder:text-text-muted focus-visible:outline-none ${
          error
            ? 'border-danger-500 focus-visible:ring-[3px] focus-visible:ring-danger-200'
            : 'border-field-border focus-visible:ring-[3px] focus-visible:ring-focus-ring'
        } ${className}`}
        {...props}
      />
      {error && <p className="text-body-sm text-danger-600">{error}</p>}
    </div>
  )
}
