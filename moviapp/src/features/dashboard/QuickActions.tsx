import { ArrowDownToLine, ArrowUpFromLine, Package, Plus, RotateCcw } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { ROLES } from '../../auth/types'
import type { Role } from '../../auth/types'
import { Reveal } from '../../components/ui/Reveal'

type Action = {
  to: string
  label: string
  icon: LucideIcon
  tone: string
  gesture: 'up' | 'rotate' | 'scale'
  roles?: Role[]
}

const ACTIONS: Action[] = [
  { to: '/ventas/nueva', label: 'Nueva venta', icon: Plus, tone: 'text-primary-700', gesture: 'scale', roles: [ROLES.SELLER] },
  { to: '/ingreso', label: 'Compra', icon: ArrowDownToLine, tone: 'text-success-700', gesture: 'up', roles: [ROLES.ADMIN] },
  { to: '/egreso', label: 'Egreso', icon: ArrowUpFromLine, tone: 'text-ink-700', gesture: 'up', roles: [ROLES.ADMIN] },
  { to: '/devoluciones', label: 'Devolución', icon: RotateCcw, tone: 'text-violet-700', gesture: 'rotate' },
  { to: '/productos/nuevo', label: 'Producto', icon: Package, tone: 'text-primary-700', gesture: 'scale', roles: [ROLES.ADMIN] },
]

/** Sin estado vacío: son links fijos. Cada rol ve solo lo que su ruta le deja abrir. */
export function QuickActions({ index = 0 }: { index?: number }) {
  const { session } = useAuth()
  const actions = ACTIONS.filter((a) => !a.roles || (session && a.roles.includes(session.role)))

  return (
    <Reveal
      as="nav"
      index={index}
      aria-label="Accesos rápidos"
      className="-mx-4 -mt-1 grid gap-2 border-y border-border bg-surface px-3 py-2.5 md:mx-0 md:mt-0 md:gap-3 md:px-4 md:py-3"
      style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
    >
      {actions.map((a) => (
        <Link
          key={a.to}
          to={a.to}
          className="qa lift flex flex-col items-center justify-center gap-1.5 rounded-xl bg-ink-100 px-1 py-2.5 text-[12.5px] font-semibold text-text md:flex-row md:gap-2.5 md:text-body-sm"
        >
          <span className={`qa-ic flex shrink-0 ${a.tone}`}>
            <a.icon className="h-5 w-5" data-g={a.gesture} strokeWidth={2} aria-hidden />
          </span>
          {a.label}
        </Link>
      ))}
    </Reveal>
  )
}
