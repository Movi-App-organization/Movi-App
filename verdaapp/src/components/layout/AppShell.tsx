import { Outlet } from 'react-router'
import { envResult } from '../../config/env'
import { BusinessLogo } from '../ui/BusinessLogo'
import { BottomNav } from './BottomNav'
import { Sidebar } from './Sidebar'

export function AppShell() {
  const businessName = envResult.ok ? envResult.env.businessName : 'Movi'
  const businessLogo = envResult.ok ? envResult.env.businessLogo : undefined

  return (
    <div className="flex min-h-dvh bg-app">
      <Sidebar businessName={businessName} businessLogo={businessLogo} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-3 md:hidden">
          <BusinessLogo name={businessName} logoUrl={businessLogo} size={32} />
          <p className="truncate text-body font-semibold text-text">{businessName}</p>
        </header>

        <main className="flex-1 overflow-y-auto p-4 pb-20 md:p-6 md:pb-6">
          <Outlet />
        </main>
      </div>

      <BottomNav />
    </div>
  )
}
