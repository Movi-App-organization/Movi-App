import { Navigate, Outlet, useLocation } from 'react-router'
import { ErrorState } from '../components/ui/ErrorState'
import { useAuth } from './useAuth'

export function RequireAuth() {
  const { status, retry } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-app">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-app">
        <ErrorState
          onRetry={retry}
          title="No pudimos verificar tu sesión"
          description="Revisá tu conexión e intentá de nuevo. Tu sesión sigue abierta."
        />
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
