import { Download as DownloadIcon, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { ROLES } from '../../auth/types'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import type { Download } from '../../lib/api'
import { runDownload } from './runDownload'

type Props = {
  download: () => Promise<Download>
  /** Texto del botón; en `look="icon"` es su nombre accesible. */
  label: string
  look?: 'button' | 'icon' | 'link'
  title?: string
}

const styles = {
  icon: 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100 disabled:opacity-50',
  link: 'inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-700 hover:underline disabled:opacity-50',
}

/** Exportar a CSV. Solo el admin lo ve; mientras descarga queda deshabilitado. */
export function ExportButton({ download, label, look = 'button', title }: Props) {
  const { session } = useAuth()
  const toast = useToast()
  const [loading, setLoading] = useState(false)

  if (session?.role !== ROLES.ADMIN) return null

  const onClick = async () => {
    setLoading(true)
    await runDownload(download, (message) => toast.show(message, 'error'))
    setLoading(false)
  }

  if (look === 'button') {
    return (
      <Button
        variant="secondary"
        className="h-11 text-body-sm"
        loading={loading}
        title={title}
        icon={<DownloadIcon className="h-[18px] w-[18px]" aria-hidden />}
        onClick={() => void onClick()}
      >
        {label}
      </Button>
    )
  }

  const size = look === 'icon' ? 'h-5 w-5' : 'h-4 w-4'
  return (
    <button
      type="button"
      className={styles[look]}
      disabled={loading}
      aria-busy={loading}
      aria-label={look === 'icon' ? label : undefined}
      title={title}
      onClick={() => void onClick()}
    >
      {loading ? <Loader2 className={`${size} animate-spin`} aria-hidden /> : <DownloadIcon className={size} aria-hidden />}
      {look === 'link' && label}
    </button>
  )
}
