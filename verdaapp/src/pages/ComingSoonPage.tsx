import type { LucideIcon } from 'lucide-react'
import { EmptyState } from '../components/ui/EmptyState'

export function ComingSoonPage({ icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <EmptyState
      icon={icon}
      title="Próximamente"
      description={`La sección "${title}" todavía no está disponible.`}
    />
  )
}
