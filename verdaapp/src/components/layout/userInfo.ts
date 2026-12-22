import type { Role } from '../../auth/types'

export function roleLabel(role: Role | undefined) {
  return role === 'admin' ? 'Administrador' : 'Vendedor'
}
