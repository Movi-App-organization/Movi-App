import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Home,
  Package,
  RotateCcw,
  Trash2,
  Activity,
  SlidersHorizontal,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Role } from '../../auth/types'
import { ROLES } from '../../auth/types'

export type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  roles?: Role[]
}

export const navItems: NavItem[] = [
  { to: '/', label: 'Inicio', icon: Home },
  { to: '/productos', label: 'Productos', icon: Package },
  { to: '/movimientos', label: 'Movimientos', icon: Activity },
  { to: '/ingreso', label: 'Compra', icon: ArrowDownToLine, roles: [ROLES.ADMIN] },
  { to: '/egreso', label: 'Egreso', icon: ArrowUpFromLine, roles: [ROLES.ADMIN] },
  { to: '/devoluciones', label: 'Devolución / cambio', icon: RotateCcw },
  { to: '/papelera', label: 'Papelera', icon: Trash2, roles: [ROLES.ADMIN] },
  { to: '/configuracion', label: 'Configuración', icon: SlidersHorizontal, roles: [ROLES.ADMIN] },
]

export function visibleNavItems(role: Role | undefined) {
  return navItems.filter((item) => !item.roles || (role && item.roles.includes(role)))
}
