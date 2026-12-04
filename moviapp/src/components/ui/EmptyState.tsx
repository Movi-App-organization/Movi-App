import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-50 text-primary-600">
        <Icon className="h-8 w-8" strokeWidth={1.5} aria-hidden />
      </div>
      <h2 className="text-h2 text-text">{title}</h2>
      {description && <p className="max-w-xs text-body-sm text-text-muted">{description}</p>}
      {action}
    </div>
  )
}
