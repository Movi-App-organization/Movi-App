import { ArrowDownToLine, ChevronUp, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { ROLES } from '../../auth/types'
import { BusinessLogo } from '../ui/BusinessLogo'
import { visibleNavItems } from './navItems'
import { roleLabel } from './userInfo'
import { UserAvatar } from './UserAvatar'
import { UserDialog } from './UserDialog'

export function Sidebar({ businessName, businessLogo }: { businessName: string; businessLogo?: string }) {
  const [collapsed, setCollapsed] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const { session } = useAuth()
  const items = visibleNavItems(session?.role)

  return (
    <aside
      aria-label="Navegación principal"
      className="hidden shrink-0 flex-col gap-5 border-r border-border bg-surface px-3.5 py-5 transition-[width] duration-base ease-out md:flex"
      style={{ width: collapsed ? 76 : 248 }}
    >
      <div className="flex items-center gap-2.5 px-1">
        <BusinessLogo name={businessName} logoUrl={businessLogo} />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm font-bold text-text">{businessName}</p>
            <p className="truncate text-caption text-text-muted">Panel de gestión</p>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-text-muted hover:bg-ink-50 hover:text-text"
          aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
        >
          {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <Link
          to="/ventas/nueva"
          className="plus-btn flex h-[42px] items-center justify-center gap-2 rounded-control bg-primary-600 text-body-sm font-semibold text-white"
          aria-label="Nueva venta"
        >
          <Plus className="plus-ic h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
          {!collapsed && <span>Nueva venta</span>}
        </Link>
        {session?.role === ROLES.ADMIN && (
          <Link
            to="/ingreso"
            className="ing-btn flex h-10 items-center justify-center gap-2 rounded-control border border-border bg-surface text-body-sm font-semibold text-text"
            aria-label="Ingreso"
          >
            <ArrowDownToLine className="ing-ic h-[18px] w-[18px] text-success-700" aria-hidden />
            {!collapsed && <span>Ingreso</span>}
          </Link>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto" aria-label="Secciones">
        {!collapsed && (
          <p className="mx-2.5 mb-1.5 mt-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
            Secciones
          </p>
        )}
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              `nav-item flex h-10 items-center gap-3 rounded-control px-2.5 text-body-sm ${
                isActive
                  ? 'bg-primary-50 font-semibold text-primary-700'
                  : 'font-medium text-ink-700 hover:bg-ink-100 hover:text-text'
              }`
            }
          >
            <item.icon className="nav-ic h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden />
            {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-border pt-3.5">
        <button
          type="button"
          onClick={() => setUserOpen(true)}
          aria-label="Abrir menú de usuario"
          aria-haspopup="dialog"
          className="flex min-h-12 w-full items-center gap-2.5 rounded-control p-1 text-left transition-colors duration-fast hover:bg-ink-100"
        >
          <UserAvatar size={36} />
          {!collapsed && (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body-sm font-semibold text-text">{session?.user.name}</span>
                <span className="text-caption text-text-muted">{roleLabel(session?.role)}</span>
              </span>
              <ChevronUp className="h-4 w-4 shrink-0 text-text-muted" aria-hidden />
            </>
          )}
        </button>
      </div>

      {userOpen && <UserDialog variant="modal" onClose={() => setUserOpen(false)} />}
    </aside>
  )
}
