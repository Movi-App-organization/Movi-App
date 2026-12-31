import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui/Button'
import { ErrorState } from '../components/ui/ErrorState'
import { Skeleton } from '../components/ui/Skeleton'
import { NotificationsSection } from '../features/notifications/NotificationsSection'
import { SettingsFields } from '../features/settings/SettingsFields'
import { toForm, toSettings } from '../features/settings/settingsForm'
import { useBusinessSettings, useSaveBusinessSettings } from '../hooks/useBusinessSettings'
import { getErrorMessage } from '../lib/errorMessage'
import type { BusinessSettings } from '../types/business-settings'

function SettingsFormView({ initial }: { initial: BusinessSettings }) {
  const [form, setForm] = useState(() => toForm(initial))
  const save = useSaveBusinessSettings()
  const values = toSettings(form)

  return (
    <form
      className="flex flex-1 flex-col md:gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (values) save.mutate(values)
      }}
    >
      <div className="flex flex-1 flex-col gap-3.5 p-4 md:flex-none md:gap-5 md:p-0">
        <p className="text-[13.5px] text-text-muted md:hidden">Estos valores se aplican solo a este negocio.</p>
        <SettingsFields
          form={form}
          readOnly={save.isPending}
          onChange={(next) => {
            setForm(next)
            save.reset()
          }}
        />
        <NotificationsSection />
      </div>
      <footer className="sticky bottom-0 flex flex-col gap-2.5 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.75rem)] pt-3 text-center md:static md:flex-row md:items-center md:justify-end md:gap-4 md:border-0 md:bg-transparent md:p-0">
        {save.isError && (
          <p role="alert" className="text-body-sm font-semibold text-danger-700">{getErrorMessage(save.error)}</p>
        )}
        {save.isSuccess && (
          <p role="status" className="text-body-sm font-semibold text-success-700">Cambios guardados</p>
        )}
        <Button type="submit" variant="confirm" size="lg" loading={save.isPending} disabled={!values}>
          Guardar cambios
        </Button>
      </footer>
    </form>
  )
}

export function SettingsPage() {
  const { data, error, isFetchedAfterMount, refetch } = useBusinessSettings()

  return (
    <div className="flex min-h-dvh flex-col md:min-h-0 md:max-w-[960px] md:gap-5">
      <header className="flex items-center gap-1 border-b border-border bg-surface px-4 py-2 md:hidden">
        <Link to="/" aria-label="Volver" className="-ml-2.5 flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 active:bg-ink-100">
          <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
        </Link>
        <h1 className="text-[17px] font-bold text-text">Configuración del negocio</h1>
      </header>
      <header className="hidden md:block">
        <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Configuración del negocio</h1>
        <p className="mt-1 text-body-sm text-text-muted">Estos valores se aplican solo a este negocio.</p>
      </header>
      {error ? (
        <ErrorState onRetry={() => void refetch()} description={getErrorMessage(error)} />
      ) : data && isFetchedAfterMount ? (
        <SettingsFormView initial={data} />
      ) : (
        <div className="flex flex-col gap-4 p-4 md:p-0">
          <Skeleton className="h-48 rounded-card" />
          <Skeleton className="h-48 rounded-card" />
        </div>
      )}
    </div>
  )
}
