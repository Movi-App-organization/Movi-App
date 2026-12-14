import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** Botón "+" (Registrar producto, Nueva venta): el + rota 90° y el botón sube 1 px. */
export function PlusButton({
  to,
  className = '',
  children,
}: {
  to: string
  className?: string
  children: ReactNode
}) {
  return (
    <Link
      to={to}
      className={`plus-btn inline-flex items-center justify-center gap-2 rounded-control bg-primary-600 font-semibold text-white ${className}`}
    >
      <Plus className="plus-ic h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
      {children}
    </Link>
  )
}
