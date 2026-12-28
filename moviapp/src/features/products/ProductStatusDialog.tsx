import { useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { DialogShell } from '../../components/ui/DialogShell'
import { STATUS_KEYS } from '../../hooks/useProductStatus'
import { readPendingDeliveries } from '../../lib/apiErrors'
import type { PendingDelivery } from '../../lib/apiErrors'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../../lib/errorMessage'
import { findSavedEdit, isUnconfirmed, lastHistoryId, refreshAfterUnconfirmed } from '../../lib/saveFeedback'
import { getProduct } from '../../services/products-service'
import type { ProductDetail } from '../../types/products'
import { ReasonField } from './edit/ReasonField'
import { PendingSalesList } from './PendingSalesList'

/** Modal con motivo para dar de baja o reactivar un producto. */
export function ProductStatusDialog({
  product,
  targetActive,
  title,
  description,
  confirmLabel,
  confirmVariant,
  placeholder,
  missingReason,
  saving,
  run,
  onDone,
  onClose,
}: {
  product: ProductDetail
  /** Cómo tiene que quedar `active`: sirve para comprobar un guardado cortado. */
  targetActive: boolean
  title: string
  description?: string
  confirmLabel: string
  confirmVariant: 'danger' | 'primary'
  placeholder: string
  missingReason: string
  saving: boolean
  /** `false`: no se guardó y quien llama ya avisó por qué. */
  run: (reason: string) => Promise<boolean>
  onDone: () => void
  onClose: () => void
}) {
  const id = String(product.id)
  const qc = useQueryClient()
  const { session } = useAuth()
  const titleId = useId()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [pending, setPending] = useState<PendingDelivery[]>([])
  const [checking, setChecking] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const busy = saving || checking

  const confirm = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setAttempts((n) => n + 1)
    const text = reason.trim()
    if (text.length < 3) {
      setError(missingReason)
      return
    }
    setError(undefined)
    setNotice(undefined)
    setPending([])
    try {
      if (await run(text)) onDone()
    } catch (err) {
      if (!isUnconfirmed(err)) {
        setNotice(getErrorMessage(err))
        setPending(readPendingDeliveries(err))
        // Pudo haber cambiado el producto (p. ej. se anuló el alta).
        void qc.invalidateQueries({ queryKey: ['product', id] })
        return
      }
      // Red cortada al guardar: se comprueba, sin afirmar que falló.
      setChecking(true)
      const fresh = await refreshAfterUnconfirmed(qc, STATUS_KEYS.map((key) => [key]), () => getProduct(id))
      setChecking(false)
      const attempt = { lastKnownId: lastHistoryId(product.history), userId: session?.user.id ?? -1, reason: text }
      if (fresh && fresh.active === targetActive && findSavedEdit(fresh.history, attempt)) return onDone()
      setNotice(fresh ? 'Todavía no vemos el cambio. Revisá el producto antes de repetirlo' : NOT_CONFIRMED_MESSAGE)
    }
  }

  // En el body: un ancestro con transform (.reveal) encerraría el `fixed` del modal.
  return createPortal(
    <DialogShell labelledBy={titleId} closeLabel="Cancelar" onClose={onClose} busy={busy} width="sm">
      <form onSubmit={confirm} noValidate className="flex flex-col gap-3">
        <p id={titleId} className="text-h2 text-text">
          {title}
        </p>
        {description && <p className="text-body-sm text-ink-600">{description}</p>}
        <ReasonField
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={255}
          error={error}
          shakeKey={attempts}
          placeholder={placeholder}
        />
        {notice && (
          <p role="alert" className="text-[13px] font-medium text-danger-700">
            {notice}
          </p>
        )}
        <PendingSalesList sales={pending} />
        <div className="mt-2 flex flex-col gap-2 md:flex-row-reverse">
          <Button type="submit" variant={confirmVariant} size="lg" className="md:h-10" loading={busy}>
            {confirmLabel}
          </Button>
          <Button variant="secondary" size="lg" className="md:h-10" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
        </div>
      </form>
    </DialogShell>,
    document.body,
  )
}
