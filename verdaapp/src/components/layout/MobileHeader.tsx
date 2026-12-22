import { useState } from 'react'
import { BusinessLogo } from '../ui/BusinessLogo'
import { UserAvatar } from './UserAvatar'
import { UserDialog } from './UserDialog'

/** Header mobile: logo, nombre del negocio y avatar que abre la hoja de usuario. */
export function MobileHeader({ businessName, businessLogo }: { businessName: string; businessLogo?: string }) {
  const [open, setOpen] = useState(false)

  return (
    <header className="flex h-[60px] shrink-0 items-center gap-2.5 border-b border-border bg-surface pl-4 pr-2 md:hidden">
      <BusinessLogo name={businessName} logoUrl={businessLogo} size={32} />
      <p className="flex-1 truncate text-body font-bold text-text">{businessName}</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir menú de usuario"
        aria-haspopup="dialog"
        className="flex h-11 w-11 items-center justify-center motion-safe:active:scale-90 motion-safe:transition-transform"
      >
        <UserAvatar size={34} />
      </button>
      {open && <UserDialog variant="sheet" onClose={() => setOpen(false)} />}
    </header>
  )
}
