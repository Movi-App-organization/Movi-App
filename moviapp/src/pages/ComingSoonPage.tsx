import type { LucideIcon } from 'lucide-react'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Reveal } from '../components/ui/Reveal'

/** Pantalla única para las secciones que todavía no tienen su pantalla real. */
export function ComingSoonPage({ icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <Reveal index={0}>
      <EmptyState
        icon={icon}
        title={title}
        description="Esta sección todavía no está disponible. Estamos trabajando en ella."
        action={
          <ButtonLink to="/" variant="secondary" className="mt-2">
            Volver al inicio
          </ButtonLink>
        }
      />
    </Reveal>
  )
}
