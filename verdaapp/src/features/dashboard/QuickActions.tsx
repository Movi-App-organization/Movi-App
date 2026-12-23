import { ArrowDownToLine, ArrowUpFromLine, Package, RotateCcw } from 'lucide-react'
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
  { to: '/ingreso', label: 'Ingreso', icon: ArrowDownToLine, tone: 'bg-success-50 text-success-700', gesture: 'up', roles: [ROLES.ADMIN] },
  { to: '/egreso', label: 'Egreso', icon: ArrowUpFromLine, tone: 'bg-ink-100 text-ink-700', gesture: 'up', roles: [ROLES.ADMIN] },
  { to: '/devoluciones', label: 'Devolución', icon: RotateCcw, tone: 'bg-violet-50 text-violet-700', gesture: 'rotate' },
  { to: '/productos/nuevo', label: 'Producto', icon: Package, tone: 'bg-primary-50 text-primary-700', gesture: 'scale', roles: [ROLES.ADMIN] },
]

/** Sin estado vacío: son links fijos. Cada rol ve solo lo que su ruta le deja abrir. */
export function QuickActions({ index = 1 }: { index?: number }) {
  const { session } = useAuth()
  const actions = ACTIONS.filter((a) => !a.roles || (session && a.roles.includes(session.role)))

  return (
    <Reveal
      as="nav"
      index={index}
      aria-label="Accesos rápidos"
      className="flex justify-around py-1 md:grid md:justify-normal md:gap-4 md:py-0"
      style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
    >
      {actions.map((a) => (
        <Link
          key={a.to}
          to={a.to}
          className="qa lift flex flex-col items-center gap-1.5 text-[12.5px] font-semibold text-text md:flex-row md:gap-3.5 md:rounded-card md:border md:border-border md:bg-surface md:p-[18px] md:text-body md:shadow-sh-1"
        >
          <span
            className={`qa-ic flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl md:h-11 md:w-11 md:rounded-xl ${a.tone}`}
          >
            <a.icon className="h-[22px] w-[22px]" data-g={a.gesture} strokeWidth={2} aria-hidden />
          </span>
          {a.label}
        </Link>
      ))}
    </Reveal>
  )
}
