import { SearchX } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'

export function NotFoundPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-app px-4">
      <EmptyState
        icon={SearchX}
        title="Página no encontrada"
        description="La página que buscás no existe o fue movida."
        action={
          <Link to="/">
            <Button variant="secondary">Volver al inicio</Button>
          </Link>
        }
      />
    </div>
  )
}
