import type { ReactNode } from 'react'

export function Chip({
  pressed,
  onClick,
  dotClassName,
  children,
}: {
  pressed: boolean
  onClick: () => void
  /** Color del puntito (clase de texto, p. ej. "text-warning-700") */
  dotClassName?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`chip inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill border px-3 text-body-sm font-medium transition-colors duration-fast ease-out hover:border-primary-200 ${
        pressed
          ? 'border-primary-200 bg-primary-50 text-primary-700'
          : 'border-border bg-surface text-ink-700'
      }`}
    >
      {dotClassName && <span className={`h-1.5 w-1.5 rounded-full bg-current ${dotClassName}`} aria-hidden />}
      {children}
    </button>
  )
}
