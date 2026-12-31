import type { ButtonHTMLAttributes } from 'react'

/** Interruptor con su texto de estado al lado. */
export function Switch({
  checked,
  label,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { checked: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`flex h-11 items-center gap-2.5 text-[13.5px] font-semibold text-ink-700 disabled:cursor-not-allowed disabled:opacity-55 ${className}`}
      {...props}
    >
      <span className={`relative h-[26px] w-11 rounded-pill transition-colors duration-fast ${checked ? 'bg-success-700' : 'bg-text-muted'}`}>
        <span className={`absolute left-[3px] top-[3px] h-5 w-5 rounded-pill bg-white shadow-sh-1 transition-transform duration-base ${checked ? 'translate-x-[18px]' : ''}`} />
      </span>
      <span className="min-w-[84px] text-left">{label}</span>
    </button>
  )
}
