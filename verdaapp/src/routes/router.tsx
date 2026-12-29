import { createBrowserRouter } from 'react-router'
import { RequireAuth } from '../auth/RequireAuth'
import { RequireRole } from '../auth/RequireRole'
import { ROLES } from '../auth/types'
import { AppShell } from '../components/layout/AppShell'
import { TrashPage } from '../pages/TrashPage'
import { HomePage } from '../pages/HomePage'
import { LoginPage } from '../pages/LoginPage'
import { MovementDetailPage } from '../pages/MovementDetailPage'
import { MovementsPage } from '../pages/MovementsPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { ProductCreatePage } from '../pages/ProductCreatePage'
import { ProductDetailPage } from '../pages/ProductDetailPage'
import { ProductEditPage } from '../pages/ProductEditPage'
import { ProductsPage } from '../pages/ProductsPage'
import { NewSalePage } from '../pages/NewSalePage'
import { ReturnPage } from '../pages/ReturnPage'
import { SettingsPage } from '../pages/SettingsPage'
import { StockInPage } from '../pages/StockInPage'
import { StockOutPage } from '../pages/StockOutPage'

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
          { path: 'ventas/nueva', element: <NewSalePage /> },
          { path: 'productos/:id', element: <ProductDetailPage /> },
          { path: 'movimientos', element: <MovementsPage /> },
          { path: 'movimientos/:id', element: <MovementDetailPage /> },
          { path: 'devoluciones', element: <ReturnPage /> },
          {
            element: <RequireRole roles={[ROLES.ADMIN]} />,
            children: [
              { path: 'productos/nuevo', element: <ProductCreatePage /> },
              { path: 'ingreso', element: <StockInPage /> },
              { path: 'productos/:id/editar', element: <ProductEditPage /> },
              { path: 'egreso', element: <StockOutPage /> },
              { path: 'papelera', element: <TrashPage /> },
              { path: 'configuracion', element: <SettingsPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
