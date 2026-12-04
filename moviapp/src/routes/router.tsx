import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Package,
  RotateCcw,
  Trash2,
  Activity,
} from 'lucide-react'
import { createBrowserRouter } from 'react-router'
import { RequireAuth } from '../auth/RequireAuth'
import { RequireRole } from '../auth/RequireRole'
import { ROLES } from '../auth/types'
import { AppShell } from '../components/layout/AppShell'
import { ComingSoonPage } from '../pages/ComingSoonPage'
import { HomePage } from '../pages/HomePage'
import { LoginPage } from '../pages/LoginPage'
import { NotFoundPage } from '../pages/NotFoundPage'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'productos', element: <ComingSoonPage icon={Package} title="Productos" /> },
          { path: 'movimientos', element: <ComingSoonPage icon={Activity} title="Movimientos" /> },
          {
            path: 'ingreso',
            element: <ComingSoonPage icon={ArrowDownToLine} title="Ingreso" />,
          },
          {
            path: 'devoluciones',
            element: <ComingSoonPage icon={RotateCcw} title="Devolución / cambio" />,
          },
          {
            element: <RequireRole roles={[ROLES.ADMIN]} />,
            children: [
              {
                path: 'egreso',
                element: <ComingSoonPage icon={ArrowUpFromLine} title="Egreso" />,
              },
              { path: 'papelera', element: <ComingSoonPage icon={Trash2} title="Papelera" /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
