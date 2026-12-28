import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Undo2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button, ButtonLink } from '../../components/ui/Button'
import { DialogShell } from '../../components/ui/DialogShell'
import { useToast } from '../../components/ui/useToast'
import { invalidateMovementData } from '../../hooks/useMovementActions'
import { useRestoreMovement } from '../../hooks/useRestoreMovement'
import { ApiError } from '../../lib/api'
import { readInsufficientStock, readInactiveBlock, readStockNotZero } from '../../lib/apiErrors'
import type { InactiveProduct } from '../../lib/apiErrors'
import { getErrorMessage } from '../../lib/errorMessage'
import type { StockShortage, VoidedMovement } from '../../types/trash'
import type { NotReverted } from '../../utils/not-reverted'
import { stockNotZeroMessage } from '../products/deactivation'
import { InactiveProductLinks } from '../products/InactiveProductLinks'
import { pronounSuffix, restoreEffectText, shortageMessage } from './restoreEffect'

/** Confirmación de "Recuperar": explica el efecto en el stock. Sin stock suficiente no se recupera. */
export function RestoreDialog({
  item,
  refetch,
  onClose,
  onRestored,
}: {
  item: VoidedMovement
  refetch: () => Promise<unknown>
  onClose: () => void
  onRestored: (item: VoidedMovement, notReverted: NotReverted[]) => void
}) {
  const uid = useId()
  const toast = useToast()
  const restore = useRestoreMovement()
  const qc = useQueryClient()
  const [shortages, setShortages] = useState<StockShortage[] | null>(null)
  /** El producto está dado de baja: no hay nada que reintentar acá. */
  const [inactive, setInactive] = useState<{ message: string; products: InactiveProduct[] } | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const confirm = async () => {
    setShortages(null)
    try {
      const notReverted = await restore.mutateAsync(item.id)
      onRestored(item, notReverted)
      onClose()
    } catch (err) {
      const found = readInsufficientStock(err)
      if (found.length > 0) {
        setShortages(found)
        // Cada intento fallido vuelve a sacudir el aviso.
        const el = alertRef.current
        if (el) {
          el.classList.remove('shake')
          void el.offsetWidth
          el.classList.add('shake')
        }
        return
      }
      const block = readInactiveBlock(err)
      if (block) {
        setInactive(block)
        return
      }
      const stockBlock = stockNotZeroMessage(readStockNotZero(err))
      if (stockBlock) {
        toast.show(stockBlock, 'info')
        void invalidateMovementData(qc)
        onClose()
        return
      }
      if (err instanceof ApiError && err.status === 409 && err.code === 'NOT_VOIDED') {
        await refetch()
        toast.show('Ya estaba recuperado', 'info')
        onClose()
        return
      }
      toast.show(getErrorMessage(err, 'No se pudo recuperar. Intentá de nuevo.'), 'error')
    }
  }

  // El foco pasa al aviso para que se lea enseguida (role="alert").
  useEffect(() => {
    if (shortages) alertRef.current?.focus()
  }, [shortages])

  const noStock = shortages !== null
  return (
    <DialogShell labelledBy={`${uid}-t`} closeLabel="Volver" onClose={onClose} busy={restore.isPending}>
      <div className="flex gap-3">
        <span className="hidden h-[42px] w-[42px] flex-none items-center justify-center rounded-xl bg-primary-50 text-primary-700 md:flex">
          <Undo2 className="h-4 w-4" strokeWidth={2.2} aria-hidden />
        </span>
        <div>
          <p id={`${uid}-t`} className="text-h2 font-bold text-text">
            ¿Recuperar <span className="font-mono">{item.ref}</span>?
          </p>
          <p className="mt-1 text-body-sm leading-[1.45] text-ink-600">{restoreEffectText(item)}</p>
        </div>
      </div>

      {noStock && (
        <div ref={alertRef} role="alert" tabIndex={-1} className="warn shake flex gap-2.5 rounded-xl border border-danger-100 bg-danger-50 px-3.5 py-3">
          <AlertTriangle className="mt-px hidden h-5 w-5 shrink-0 text-danger-700 md:block" aria-hidden />
          <div>
            <p className="text-body-sm font-bold text-danger-800">No hay stock para recuperar{pronounSuffix(item.type)}</p>
            <p className="mt-0.5 text-[13px] leading-[1.45] text-danger-700">
              {shortageMessage(item.type, shortages)} Cargá una compra y volvé a intentar, o dej{pronounSuffix(item.type) === 'la' ? 'ala' : 'alo'} en la papelera.
            </p>
          </div>
        </div>
      )}

      {inactive && (
        <p role="alert" className="rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-[13px] font-medium leading-[1.45] text-warning-700">
          {inactive.message}
        </p>
      )}

      <div className="flex flex-col gap-2 md:flex-row-reverse">
        {inactive ? (
          <InactiveProductLinks products={inactive.products} asButtons />
        ) : noStock ? (
          <ButtonLink to="/ingreso" size="lg" className="md:h-10">
            Cargar compra
          </ButtonLink>
        ) : (
          <Button size="lg" className="md:h-10" data-autofocus="" loading={restore.isPending} icon={<Undo2 className="h-4 w-4" strokeWidth={2.2} aria-hidden />} onClick={() => void confirm()}>
            Recuperar
          </Button>
        )}
        <Button variant="secondary" size="lg" className="md:h-10" disabled={restore.isPending} onClick={onClose}>
          Volver
        </Button>
      </div>
    </DialogShell>
  )
}
