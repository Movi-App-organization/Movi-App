import { useQueryClient } from '@tanstack/react-query'
import { Ban } from 'lucide-react'
import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { DialogShell } from '../../components/ui/DialogShell'
import { useToast } from '../../components/ui/useToast'
import { DEACTIVATE_KEYS, useDeactivateProduct } from '../../hooks/useDeactivateProduct'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../../lib/errorMessage'
import { findSavedEdit, isUnconfirmed, lastHistoryId, refreshAfterUnconfirmed } from '../../lib/saveFeedback'
import { getProduct } from '../../services/products-service'
import type { ProductDetail } from '../../types/products'
import { DEACTIVATE_PRODUCT_TEXT, productBlockMessage } from './deactivation'
import { ReasonField } from './edit/ReasonField'

export function DeactivateProduct({ product, className = '' }: { product: ProductDetail; className?: string }) {
  const id = String(product.id)
  const toast = useToast()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { session } = useAuth()
  const titleId = useId()
  const deactivate = useDeactivateProduct(id)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [checking, setChecking] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const busy = deactivate.isPending || checking
  const blocked = productBlockMessage(product.totalStock)

  const done = () => {
    toast.show('Producto dado de baja')
    navigate('/productos', { replace: true })
  }

  const confirm = (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setAttempts((n) => n + 1)
    const text = reason.trim()
    if (text.length < 3) {
      setError('Contanos por qué lo das de baja (mínimo 3 letras).')
      return
    }
    setError(undefined)
    setNotice(undefined)
    deactivate.mutate(text, {
      onSuccess: (res) => {
        if (res.status === 'done') return done()
        setOpen(false)
        toast.show(productBlockMessage(res.stock) ?? '', 'info')
      },
      onError: async (err) => {
        if (!isUnconfirmed(err)) {
          setNotice(getErrorMessage(err))
          return
        }
        // Red cortada al guardar: se comprueba, sin afirmar que falló.
        setChecking(true)
        const fresh = await refreshAfterUnconfirmed(qc, DEACTIVATE_KEYS.map((key) => [key]), () => getProduct(id))
        setChecking(false)
        const attempt = { lastKnownId: lastHistoryId(product.history), userId: session?.user.id ?? -1, reason: text }
        if (fresh && !fresh.active && findSavedEdit(fresh.history, attempt)) return done()
        setNotice(fresh ? 'Todavía no vemos el cambio. Revisá el producto antes de repetirlo' : NOT_CONFIRMED_MESSAGE)
      },
    })
  }

  return (
    <>
      {/* aria-disabled y no disabled: tiene que responder para explicar por qué no se puede. */}
      <Button
        variant="secondary"
        aria-disabled={blocked ? true : undefined}
        icon={<Ban className="h-[18px] w-[18px] text-danger-700" aria-hidden />}
        className={`aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${className}`}
        onClick={() => {
          if (blocked) return toast.show(blocked, 'info')
          setReason('')
          setError(undefined)
          setNotice(undefined)
          setOpen(true)
        }}
      >
        Dar de baja
      </Button>

      {/* En el body: un ancestro con transform (.reveal) encerraría el `fixed` del modal. */}
      {open &&
        createPortal(
          <DialogShell labelledBy={titleId} closeLabel="Cancelar" onClose={() => setOpen(false)} busy={busy} width="sm">
            <form onSubmit={confirm} noValidate className="flex flex-col gap-3">
              <p id={titleId} className="text-h2 text-text">
                ¿Dar de baja {product.name}?
              </p>
              <p className="text-body-sm text-ink-600">{DEACTIVATE_PRODUCT_TEXT}</p>
              <ReasonField
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={255}
                error={error}
                shakeKey={attempts}
                placeholder="Ej.: no se vende más"
              />
              {notice && (
                <p role="alert" className="text-[13px] font-medium text-danger-700">
                  {notice}
                </p>
              )}
              <div className="mt-2 flex flex-col gap-2 md:flex-row-reverse">
                <Button type="submit" variant="danger" size="lg" className="md:h-10" loading={busy}>
                  Dar de baja
                </Button>
                <Button variant="secondary" size="lg" className="md:h-10" disabled={busy} onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
              </div>
            </form>
          </DialogShell>,
          document.body,
        )}
    </>
  )
}
