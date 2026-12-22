import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { VerdaLogo } from '../components/ui/VerdaLogo'
import { getLoginErrorMessage } from '../lib/errorMessage'

const loginSchema = z.object({
  email: z.email({ message: 'Ingresá un email válido' }),
  password: z.string().min(1, 'Ingresá tu contraseña'),
})

type LoginForm = z.infer<typeof loginSchema>

export function LoginPage() {
  const { status, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) })

  if (status === 'authenticated') {
    const from = (location.state as { from?: { pathname: string } } | null)?.from
    return <Navigate to={from?.pathname ?? '/'} replace />
  }

  const onSubmit = async (data: LoginForm) => {
    setFormError(null)
    try {
      await login(data.email, data.password)
      navigate('/', { replace: true })
    } catch (err) {
      setFormError(getLoginErrorMessage(err))
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-app px-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-9 flex justify-center">
          <VerdaLogo className="h-7 text-text" />
        </h1>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6 shadow-sh-1"
          noValidate
        >
          <Input
            label="Email"
            type="email"
            autoComplete="username"
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Contraseña"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          {formError && (
            <p role="alert" className="text-body-sm text-danger-600">
              {formError}
            </p>
          )}
          <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
            Ingresar
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-caption text-text-muted">
          <span>Funciona con</span>
          <span className="font-semibold">Movi</span>
        </div>
      </div>
    </div>
  )
}
