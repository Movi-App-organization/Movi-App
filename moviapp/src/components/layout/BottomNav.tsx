import { LogOut, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { NavLink } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { visibleNavItems } from './navItems'

const PRIMARY_COUNT = 4

export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const { session, logout } = useAuth()
  const items = visibleNavItems(session?.role)
  const primary = items.slice(0, PRIMARY_COUNT)
  const rest = items.slice(PRIMARY_COUNT)

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 flex-col items-center gap-1 py-2 text-caption font-medium ${
      isActive ? 'text-primary-600' : 'text-text-muted'
    }`

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {primary.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={linkClass}>
            <item.icon className="h-5 w-5" strokeWidth={2} aria-hidden />
            {item.label}
          </NavLink>
        ))}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex flex-1 flex-col items-center gap-1 py-2 text-caption font-medium text-text-muted"
          >
            <Menu className="h-5 w-5" strokeWidth={2} aria-hidden />
            Más
          </button>
        )}
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 bg-ink-900/40"
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-card border-t border-border bg-surface p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-h2 text-text">Más</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-control text-text-muted hover:bg-ink-50"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="flex flex-col gap-1">
              {rest.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-control px-3 py-2.5 text-body font-medium ${
                        isActive ? 'bg-primary-50 text-primary-700' : 'text-text'
                      }`
                    }
                  >
                    <item.icon className="h-5 w-5" strokeWidth={2} aria-hidden />
                    {item.label}
                  </NavLink>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-body font-medium text-danger-600"
                >
                  <LogOut className="h-5 w-5" strokeWidth={2} aria-hidden />
                  Cerrar sesión
                </button>
              </li>
            </ul>
          </div>
        </div>
      )}
    </>
  )
}
