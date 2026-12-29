import { describe, expect, it } from 'vitest'
import { ROLES } from '../../auth/types'
import { visibleNavItems } from './navItems'

const paths = (role: Parameters<typeof visibleNavItems>[0]) => visibleNavItems(role).map((i) => i.to)

describe('menú por rol', () => {
  it('el admin ve todo', () => {
    expect(paths(ROLES.ADMIN)).toEqual(['/', '/productos', '/movimientos', '/ingreso', '/egreso', '/devoluciones', '/papelera', '/configuracion'])
  })
  it('el vendedor no ve ingreso, egreso, papelera ni configuración', () => {
    expect(paths(ROLES.SELLER)).toEqual(['/', '/productos', '/movimientos', '/devoluciones'])
  })
})
