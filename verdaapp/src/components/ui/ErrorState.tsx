import { AlertCircle } from 'lucide-react'
import { Button } from './Button'

export function ErrorState({
  onRetry,
  title = 'No pudimos cargar los datos',
  description = 'Revisá tu conexión e intentá de nuevo.',
}: {
  onRetry: () => void
  title?: string
  description?: string
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-card bg-danger-50 text-danger-700">
        <AlertCircle className="h-6 w-6" aria-hidden />
      </span>
      <p className="text-body font-bold text-text">{title}</p>
      <p className="max-w-xs text-body-sm text-text-muted">{description}</p>
      <Button variant="secondary" className="mt-2" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  )
}
