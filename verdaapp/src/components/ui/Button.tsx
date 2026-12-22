import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'

type Variant = 'primary' | 'confirm' | 'danger' | 'secondary' | 'ghost' | 'icon'
type Size = 'sm' | 'md' | 'lg'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
}

const base =
  'inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-[background-color,color,box-shadow,transform] duration-fast ease-out motion-safe:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50'

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-body-sm',
  md: 'h-10 px-4 text-body',
  lg: 'h-12 px-5 text-body',
}

const variants: Record<Variant, string> = {
  primary: 'bg-primary-600 text-on-action hover:bg-primary-700',
  confirm: 'bg-success-600 text-on-confirm hover:bg-success-700',
  danger: 'bg-danger-600 text-on-danger hover:bg-danger-700',
  secondary: 'border border-border bg-surface text-text hover:bg-ink-50',
  ghost: 'text-action hover:bg-primary-50',
  icon: 'h-10 w-10 rounded-control border border-border bg-surface p-0 text-text hover:bg-ink-50',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`${base} ${variant === 'icon' ? '' : sizes[size]} ${variants[variant]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
}

/** Enlace con el aspecto de un Button (un solo elemento interactivo, sin <button> dentro de <a>). */
export function ButtonLink({
  to,
  variant = 'primary',
  size = 'md',
  icon,
  className = '',
  children,
}: {
  to: string
  variant?: Variant
  size?: Size
  icon?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <Link to={to} className={`${base} ${variant === 'icon' ? '' : sizes[size]} ${variants[variant]} ${className}`}>
      {icon}
      {children}
    </Link>
  )
}
