import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Ban } from 'lucide-react'
import { useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { inputClass } from '../../components/ui/fieldStyles'
import { useToast } from '../../components/ui/useToast'
import { invalidateMovementData, useVoidMovement } from '../../hooks/useMovementActions'
import { ApiError } from '../../lib/api'
import { readInsufficientStock, readInactiveBlock, readStockNotZero } from '../../lib/apiErrors'
import { getErrorMessage } from '../../lib/errorMessage'
import type { EntityRef, MovementDetail } from '../../types/movement-detail'
import { notRevertedText } from '../../utils/not-reverted'
import { stockNotZeroMessage } from '../products/deactivation'
import { useShake } from '../stock/shared/useShake'
import type { VoidBlock } from './detailState'
import { DialogShell } from '../../components/ui/DialogShell'
import { voidEffectText, voidLabels } from './voidEffect'

const schema = z.object({
  reason: z.string().trim().min(3, 'Escribí el motivo (mínimo 3 letras) para poder anular.').max(255, 'Máximo 255 caracteres.'),
})
type Values = z.infer<typeof schema>

/** Lee `details: [{ id, ref }]` de un 409; si no viene o es inválido, devuelve []. */
function readRefs(details: unknown): EntityRef[] {
  if (!Array.isArray(details)) return []
  return details.filter((d): d is EntityRef => !!d && typeof d === 'object' && 'id' in d && typeof (d as EntityRef).ref === 'string')
}

const CONFLICT_CODES: Record<string, VoidBlock['kind']> = {
  SALE_HAS_RETURNS: 'returns',
  EXCHANGE_SALE: 'exchange',
  PRODUCT_IN_USE: 'productInUse',
  NOT_LATEST_EDIT: 'notLatestEdit',
}

export function VoidDialog({
  detail,
  onClose,
  onBlocked,
  onVoided,
}: {
  detail: MovementDetail
  onClose: () => void
  onBlocked: (block: VoidBlock) => void
  /** Se anuló bien (antes de cerrar): la pantalla de detalle anima el cambio. */
  onVoided?: () => void
}) {
  const uid = useId()
  const toast = useToast()
  const qc = useQueryClient()
  const mutation = useVoidMovement(detail.id)
  const labels = voidLabels(detail.type, detail.productActive)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { reason: '' } })
  const [attempt, setAttempt] = useState(0)
  const error = form.formState.errors.reason?.message
  const shake = useShake<HTMLDivElement>(Boolean(error), attempt)

  const submit = form.handleSubmit(
    async (values) => {
      try {
        const notReverted = await mutation.mutateAsync({ reason: values.reason })
        onVoided?.()
        toast.show([labels.done, notRevertedText(notReverted)].filter(Boolean).join('. '), 'success')
        onClose()
      } catch (err) {
        const kind = err instanceof ApiError && err.status === 409 ? CONFLICT_CODES[err.code] : undefined
        if (kind) {
          onBlocked({ kind, refs: readRefs((err as ApiError).details), message: (err as ApiError).message })
          onClose()
          return
        }
        const inactive = readInactiveBlock(err)
        if (inactive) {
          onBlocked({ kind: 'productInactive', refs: [], ...inactive })
          onClose()
          return
        }
        const stockBlock = stockNotZeroMessage(readStockNotZero(err))
        if (stockBlock) {
          toast.show(stockBlock, 'info')
          void invalidateMovementData(qc)
          onClose()
          return
        }
        const shortages = readInsufficientStock(err)
        if (shortages.length > 0) {
          const first = shortages[0]
          const more = shortages.length > 1 ? ` y ${shortages.length - 1} más` : ''
          toast.show(
            `No se puede anular: ${first.name}${more} no tiene stock suficiente (hay ${first.available} u. y hacen falta ${first.requested}).`,
            'error',
          )
          return
        }
        toast.show(getErrorMessage(err, 'No se pudo anular. Intentá de nuevo.'), 'error')
      }
    },
    () => setAttempt((a) => a + 1),
  )

  return (
    <DialogShell labelledBy={`${uid}-t`} closeLabel="Volver" onClose={onClose} busy={mutation.isPending} initialFocus="container">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5 md:gap-4">
        <div className="flex gap-3">
          <span className="hidden h-[42px] w-[42px] flex-none items-center justify-center rounded-xl bg-danger-50 text-danger-600 md:flex">
            <Ban className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div>
            <p id={`${uid}-t`} className="text-h2 font-bold text-text">
              ¿{labels.action} <span className="font-mono">{detail.ref}</span>?
            </p>
            <p className="mt-1 text-body-sm leading-[1.45] text-ink-600">{voidEffectText(detail)}</p>
          </div>
        </div>

        <div ref={shake}>
          <Field label="Motivo" required error={error}>
            {(p) => (
              <input
                {...p}
                {...form.register('reason')}
                autoComplete="off"
                placeholder="Ej.: se cargó dos veces"
                className={inputClass(Boolean(error))}
              />
            )}
          </Field>
        </div>

        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <Button type="submit" variant="danger" size="lg" className="md:h-10" loading={mutation.isPending}>
            {labels.action}
          </Button>
          <Button variant="secondary" size="lg" className="md:h-10" disabled={mutation.isPending} onClick={onClose}>
            Volver
          </Button>
        </div>
      </form>
    </DialogShell>
  )
}
