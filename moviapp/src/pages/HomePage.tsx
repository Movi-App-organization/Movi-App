import { useAuth } from '../auth/useAuth'
import { Card } from '../components/ui/Card'

export function HomePage() {
  const { session } = useAuth()

  if (!session) return null

  const roleLabel = session.role === 'admin' ? 'Administrador' : 'Vendedor'

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-6">
        <h1 className="text-h1 text-text">Hola, {session.user.name.split(' ')[0]}</h1>
        <p className="mt-1 text-body text-text-muted">
          {roleLabel} en <span className="font-medium text-text">{session.business.name}</span>
        </p>
      </Card>
    </div>
  )
}
