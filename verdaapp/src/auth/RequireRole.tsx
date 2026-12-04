import { Navigate, Outlet } from 'react-router'
import { useAuth } from './useAuth'
import type { Role } from './types'

export function RequireRole({ roles }: { roles: Role[] }) {
  const { session } = useAuth()

  if (!session || !roles.includes(session.role)) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
