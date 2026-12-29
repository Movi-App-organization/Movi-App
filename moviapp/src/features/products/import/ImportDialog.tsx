import { Loader2, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { DialogShell } from '../../../components/ui/DialogShell'
import { useToast } from '../../../components/ui/useToast'
import { useInvalidateImport } from '../../../hooks/useImportProducts'
import { confirmImport, downloadImportTemplate, previewImport } from '../../../services/import-service'
import type { ImportRow } from '../../../types/import'
import { runDownload } from '../../export/runDownload'
import { checkRows, confirmRows, runOnce } from './importFlow'
import type { ImportState } from './importFlow'
import { DoneView, PreviewView, StartView } from './ImportViews'
import { readImportFile } from './parseCsv'

const TITLES: Partial<Record<ImportState['step'], string>> = {
  unconfirmed: 'No sabemos si se guardó',
  done: 'Importación registrada',
}

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<ImportState>({ step: 'start' })
  const [downloading, setDownloading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  const invalidate = useInvalidateImport()
  const toast = useToast()
  const titleId = useId()
  const busy = state.step === 'confirming'

  const check = async (rows: ImportRow[]) => {
    setState({ step: 'checking' })
    setState(await checkRows(rows, previewImport))
  }

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Se vacía para que elegir otra vez el mismo archivo (ya corregido) vuelva a disparar el cambio.
    event.target.value = ''
    if (!file) return
    setState({ step: 'checking' })
    const read = await readImportFile(file)
    if ('error' in read) setState({ step: 'start', error: read.error })
    else await check(read.rows)
  }

  const onConfirm = () => {
    if (state.step !== 'preview') return
    const { rows, preview } = state
    void runOnce(sending, async () => {
      setState({ step: 'confirming', rows, preview })
      setState(await confirmRows(rows, preview, confirmImport, invalidate))
    })
  }

  const onTemplate = async () => {
    setDownloading(true)
    await runDownload(downloadImportTemplate, (message) => toast.show(message, 'error'))
    setDownloading(false)
  }

  const pick = () => input.current?.click()

  // En el body: el botón que lo abre está dentro de contenedores animados.
  return createPortal(
    <DialogShell labelledBy={titleId} closeLabel="Cerrar" onClose={onClose} busy={busy} width="xl">
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-h2 font-bold text-text">
          {TITLES[state.step] ?? 'Importar productos'}
        </h2>
        <button
          type="button"
          aria-label="Cerrar"
          disabled={busy}
          onClick={onClose}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-ink-600 hover:bg-ink-50 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => void onFile(e)} />

      {state.step === 'start' && (
        <StartView error={state.error} downloading={downloading} onTemplate={() => void onTemplate()} onPick={pick} />
      )}

      {state.step === 'checking' && (
        <p role="status" className="flex items-center justify-center gap-2 py-8 text-body-sm text-text-muted">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          Revisando el archivo…
        </p>
      )}

      {state.step === 'checkFailed' && (
        <>
          <p role="alert" className="text-body-sm text-danger-700">
            {state.message}
          </p>
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button size="lg" className="md:h-10 md:flex-1" onClick={() => void check(state.rows)}>
              Reintentar
            </Button>
            <Button variant="secondary" size="lg" className="md:h-10" onClick={pick}>
              Elegir otro archivo
            </Button>
          </div>
        </>
      )}

      {(state.step === 'preview' || state.step === 'confirming') && (
        <PreviewView
          preview={state.preview}
          notice={state.step === 'preview' ? state.notice : undefined}
          confirming={state.step === 'confirming'}
          onConfirm={onConfirm}
          onPickOther={pick}
        />
      )}

      {state.step === 'unconfirmed' && (
        <>
          <p role="alert" className="text-body-sm text-ink-600">
            {state.message}
          </p>
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Link
              to="/movimientos"
              className="inline-flex h-12 items-center justify-center rounded-control bg-primary-600 px-5 text-body font-medium text-white hover:bg-primary-700 md:h-10 md:flex-1"
            >
              Revisar el historial
            </Link>
            <Button variant="secondary" size="lg" className="md:h-10" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </>
      )}

      {state.step === 'done' && <DoneView result={state.result} onClose={onClose} />}
    </DialogShell>,
    document.body,
  )
}
