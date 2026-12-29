import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AuthContext } from './context'
import type { AuthContextValue } from './context'
import { RequireRole } from './RequireRole'
import { ROLES } from './types'
import type { Role } from './types'

// El vendedor no monta la pantalla, así que tampoco pide /business-settings.
const render = (role: Role) =>
  renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      { value: { session: { role } } as AuthContextValue },
      createElement(MemoryRouter, { initialEntries: ['/configuracion'] },
        createElement(Routes, null,
          createElement(Route, { element: createElement(RequireRole, { roles: [ROLES.ADMIN] }) },
            createElement(Route, { path: '/configuracion', element: createElement('p', null, 'pantalla') })))),
    ),
  )

describe('ruta de configuración', () => {
  it('el admin la ve y el vendedor no', () => {
    expect(render(ROLES.ADMIN)).toContain('pantalla')
    expect(render(ROLES.SELLER)).not.toContain('pantalla')
  })
})
