import {
  ArrowDownToLine,
  ArrowUpFromLine,
  RotateCcw,
  Trash2,
  Activity,
  ShoppingCart,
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
import { ProductCreatePage } from '../pages/ProductCreatePage'
import { ProductDetailPage } from '../pages/ProductDetailPage'
import { ProductEditPage } from '../pages/ProductEditPage'
import { ProductsPage } from '../pages/ProductsPage'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'productos', element: <ProductsPage /> },
          { path: 'ventas/nueva', element: <ComingSoonPage icon={ShoppingCart} title="Nueva venta" /> },
          { path: 'productos/nuevo', element: <ProductCreatePage /> },
          { path: 'productos/:id', element: <ProductDetailPage /> },
          { path: 'productos/:id/editar', element: <ProductEditPage /> },
          { path: 'movimientos', element: <ComingSoonPage icon={Activity} title="Movimientos" /> },
          { path: 'movimientos/:id', element: <ComingSoonPage icon={Activity} title="Detalle de movimiento" /> },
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
