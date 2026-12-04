import { LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useState } from 'react'
import { NavLink } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { Avatar } from '../ui/Avatar'
import { BusinessLogo } from '../ui/BusinessLogo'
import { visibleNavItems } from './navItems'

export function Sidebar({ businessName, businessLogo }: { businessName: string; businessLogo?: string }) {
  const [collapsed, setCollapsed] = useState(false)
  const { session, logout } = useAuth()
  const items = visibleNavItems(session?.role)

  return (
    <aside
      className="hidden shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-base ease-out md:flex"
      style={{ width: collapsed ? 76 : 248 }}
    >
      <div className="flex items-center gap-3 p-4">
        <BusinessLogo name={businessName} logoUrl={businessLogo} />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm font-semibold text-text">{businessName}</p>
            <p className="truncate text-caption text-text-muted">Panel de gestión</p>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-text-muted hover:bg-ink-50 hover:text-text"
          aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2">
        {!collapsed && (
          <p className="px-3 pb-2 pt-2 text-caption font-semibold tracking-wide text-text-muted">
            SECCIONES
          </p>
        )}
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-control px-3 py-2 text-body-sm font-medium transition-colors duration-fast ease-out ${
                    isActive
                      ? 'bg-primary-50 text-primary-700'
                      : 'text-text-muted hover:bg-ink-50 hover:text-text'
                  }`
                }
                title={collapsed ? item.label : undefined}
              >
                <item.icon className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex items-center gap-3 border-t border-border p-4">
        <Avatar name={session?.user.name ?? ''} />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm font-medium text-text">{session?.user.name}</p>
            <p className="truncate text-caption text-text-muted">
              {session?.role === 'admin' ? 'Administrador' : 'Vendedor'}
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-text-muted hover:bg-ink-50 hover:text-text"
          aria-label="Cerrar sesión"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  )
}
