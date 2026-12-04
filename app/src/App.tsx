import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { RouterProvider } from 'react-router'
import { AuthProvider } from './auth/AuthContext'
import { EnvErrorScreen } from './config/EnvErrorScreen'
import { envResult } from './config/env'
import { ToastProvider } from './components/ui/Toast'
import { queryClient } from './lib/queryClient'
import { router } from './routes/router'

function Configured({ theme, businessName }: { theme: string; businessName: string }) {
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    document.title = `${businessName} · Panel`
  }, [theme, businessName])

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

function App() {
  if (!envResult.ok) {
    return <EnvErrorScreen message={envResult.message} />
  }

  return <Configured theme={envResult.env.theme} businessName={envResult.env.businessName} />
}

export default App
