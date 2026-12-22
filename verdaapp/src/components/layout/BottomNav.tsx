import { Activity, Home, Menu, Package, Plus, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useCallback, useId, useState } from 'react'
import { Link, NavLink } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { DialogShell } from '../ui/DialogShell'
import { visibleNavItems } from './navItems'
import type { NavItem } from './navItems'

type Tab = { to: string; label: string; icon: LucideIcon; gesture: string }

const LEFT: Tab[] = [
  { to: '/', label: 'Inicio', icon: Home, gesture: 'inicio' },
  { to: '/productos', label: 'Productos', icon: Package, gesture: 'productos' },
]
const RIGHT_LINK: Tab = { to: '/movimientos', label: 'Movimientos', icon: Activity, gesture: 'movimientos' }

const itemClass = 'bn-item flex w-16 flex-col items-center gap-[3px] text-[11px] [-webkit-tap-highlight-color:transparent]'

function TabContent({ tab, active }: { tab: Tab; active: boolean }) {
  return (
    <>
      <span
        className={`bn-pill flex h-[30px] w-[52px] items-center justify-center rounded-pill ${
          active ? 'bg-primary-50' : ''
        }`}
      >
        <tab.icon className="bn-ic h-6 w-6" data-g={tab.gesture} strokeWidth={2} aria-hidden />
      </span>
      <span>{tab.label}</span>
    </>
  )
}

function MoreSheet({ items, onClose }: { items: NavItem[]; onClose: () => void }) {
  const titleId = useId()
  return (
    <DialogShell labelledBy={titleId} closeLabel="Cerrar" onClose={onClose} variant="mobile-sheet" gap="gap-1">
      <div className="flex items-center justify-between">
        <p id={titleId} className="text-h2 text-text">
          Más
        </p>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-control text-text-muted hover:bg-ink-50"
          aria-label="Cerrar"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              onClick={onClose}
              className={({ isActive }) =>
                `flex min-h-14 items-center gap-3.5 px-1 text-body font-semibold ${isActive ? 'text-primary-700' : 'text-text'}`
              }
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink-100 text-ink-700">
                <item.icon className="h-5 w-5" strokeWidth={2} aria-hidden />
              </span>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </DialogShell>
  )
}

export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const { session } = useAuth()
  const closeMore = useCallback(() => setMoreOpen(false), [])
  // Todo lo que no está en la barra va a "Más".
  const inBar = new Set([...LEFT, RIGHT_LINK].map((t) => t.to))
  const rest = visibleNavItems(session?.role).filter((i) => !inBar.has(i.to))
  const more: Tab = { to: '', label: 'Más', icon: Menu, gesture: 'mas' }

  const navLink = (tab: Tab) => (
    <NavLink
      key={tab.to}
      to={tab.to}
      end={tab.to === '/'}
      className={({ isActive }) =>
        `${itemClass} ${isActive ? 'font-bold text-primary-700' : 'font-medium text-text-muted'}`
      }
    >
      {({ isActive }) => <TabContent tab={tab} active={isActive} />}
    </NavLink>
  )

  return (
    <>
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-40 flex items-start justify-around border-t border-border bg-surface/95 px-2 pb-[calc(env(safe-area-inset-bottom)+1.625rem)] pt-2 md:hidden"
      >
        {LEFT.map(navLink)}
        <Link
          to="/ventas/nueva"
          aria-label="Nueva venta"
          className="bn-sell -mt-[26px] flex w-[72px] flex-col items-center gap-1 text-[11px] font-semibold text-primary-700 [-webkit-tap-highlight-color:transparent]"
        >
          <span className="bn-sell-btn flex h-14 w-14 items-center justify-center rounded-card border-4 border-surface text-on-action shadow-[0_8px_20px_color-mix(in_srgb,var(--color-primary-600)_35%,transparent)]">
            <Plus className="plus-ic h-[26px] w-[26px]" strokeWidth={2.4} aria-hidden />
          </span>
          Vender
        </Link>
        {navLink(RIGHT_LINK)}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className={`${itemClass} font-medium text-text-muted`}
          >
            <TabContent tab={more} active={moreOpen} />
          </button>
        )}
      </nav>

      {moreOpen && <MoreSheet items={rest} onClose={closeMore} />}
    </>
  )
}
