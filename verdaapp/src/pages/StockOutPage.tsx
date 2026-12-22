import { ChevronLeft } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Reveal } from '../components/ui/Reveal'
import { EgresoAside, EgresoFooter } from '../features/stock/egreso/EgresoSummary'
import { EgresoList } from '../features/stock/egreso/EgresoList'
import { ReasonPicker } from '../features/stock/egreso/ReasonPicker'
import {
  blockReason,
  buildReason,
  EMPTY_OUT,
  isOutEmpty,
  parseOutDraft,
} from '../features/stock/egreso/stockOut'
import type { OutDraft } from '../features/stock/egreso/stockOut'
import { addOrIncrement, applyAvailable, removeLine, setQuantity, totalUnits } from '../features/stock/shared/stockLines'
import { VariantSearch } from '../features/stock/shared/VariantSearch'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { readInsufficientStock } from '../lib/apiErrors'
import { getErrorMessage } from '../lib/errorMessage'
import { isUnconfirmed } from '../lib/saveFeedback'
import { useStockDraft } from '../hooks/useStockDraft'
import { useStockOut } from '../hooks/useStockIn'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import type { Reason } from '../features/stock/egreso/stockOut'
import type { StockLine, VariantResult } from '../types/stock'

export function StockOutPage() {
  const navigate = useNavigate()
  const desktop = useIsDesktop()
  const [draft, setDraft, discard] = useStockDraft<OutDraft>('egreso', EMPTY_OUT, parseOutDraft, isOutEmpty)
  const stockOut = useStockOut()
  const confirmed = stockOut.data
  const [lastAdded, setLastAdded] = useState<string | null>(null)
  const [stockChanged, setStockChanged] = useState(false)
  // Un intento se cortó sin respuesta: pudo registrarse. El próximo intento pide confirmación.
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [askRepeat, setAskRepeat] = useState(false)

  const lines = draft.items
  const setLines = (fn: (l: StockLine[]) => StockLine[]) => setDraft((d) => ({ ...d, items: fn(d.items) }))

  const guard = useUnsavedGuard(lines.length > 0 && !confirmed)

  const add = useCallback((v: VariantResult) => {
    setLastAdded(String(v.variantId))
    setLines((cur) => addOrIncrement(cur, v))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const block = blockReason(draft)
  const send = () => {
    setStockChanged(false)
    stockOut.mutate(
      {
        reason: buildReason(draft.reason as Reason, draft.detail),
        items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
      },
      {
        // El borrador se borra solo con éxito confirmado (o al cancelar).
        onSuccess: () => {
          discard()
          setUnconfirmed(false)
        },
        onError: (err) => {
          if (isUnconfirmed(err)) setUnconfirmed(true)
          // 409: no alcanza el stock. Se corrige el disponible de las filas afectadas; la lista queda.
          const conflicts = readInsufficientStock(err)
          if (conflicts.length === 0) return
          setStockChanged(true)
          setLines((cur) => applyAvailable(cur, conflicts))
        },
      },
    )
  }

  const confirm = () => {
    if (block || stockOut.isPending || !draft.reason) return
    if (unconfirmed) setAskRepeat(true)
    else send()
  }

  const summary = {
    reasonLabel: draft.reason || 'Sin motivo',
    units: totalUnits(lines),
    block,
    confirmed,
    saving: stockOut.isPending,
    failure: (stockOut.isError ? (stockChanged ? 'stock' : 'error') : 'none') as 'none' | 'error' | 'stock',
    errorMessage: stockOut.isError ? getErrorMessage(stockOut.error) : '',
    onConfirm: confirm,
    onCancel: () => {
      // Con productos en la lista, el guard de salida pregunta y borra. Sin lista, se borra acá.
      if (lines.length === 0) discard()
      navigate('/')
    },
  }

  const search = confirmed ? null : (
    <VariantSearch
      actionLabel="Agregar"
      stockLabel="Disponible"
      placeholder={desktop ? 'Buscá el producto a descontar por código o referencia' : 'Buscá el producto a descontar'}
      iconClassName="text-text-muted"
      onPick={add}
    />
  )

  return (
    <div className="flex flex-col md:gap-5">
      <header className="sticky top-0 z-20 flex flex-col gap-2.5 border-b border-border bg-surface px-4 pb-3.5 pt-2 md:hidden">
        <div className="-ml-2.5 flex items-center gap-1">
          <Link
            to="/"
            aria-label="Volver"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
          >
            <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
          </Link>
          <h1 className="flex-1 text-[17px] font-bold text-text">Egreso de stock</h1>
        </div>
        {!desktop && search}
      </header>

      <Reveal as="header" index={0} className="hidden md:block">
        <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Egreso de stock</h1>
        <p className="mt-1 text-body-sm text-text-muted">
          Salidas que no son ventas: pérdidas, roturas o uso interno. El sistema verifica el stock antes de descontar.
        </p>
      </Reveal>

      <div className="flex flex-wrap items-start gap-6 p-4 pb-44 md:p-0">
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-3.5 md:gap-4">
          {desktop && search && <Reveal index={1} className="relative z-30">{search}</Reveal>}
          <Reveal index={2}>
            <EgresoList
              lines={lines}
              units={summary.units}
              lastAdded={lastAdded}
              readOnly={Boolean(confirmed) || stockOut.isPending}
              onQuantity={(id, n) => {
                stockOut.reset()
                setLines((cur) => setQuantity(cur, id, n))
              }}
              onRemove={(id) => {
                stockOut.reset()
                setLines((cur) => removeLine(cur, id))
              }}
            />
          </Reveal>
          <ReasonPicker
            reason={draft.reason}
            detail={draft.detail}
            disabled={Boolean(confirmed) || stockOut.isPending}
            onReason={(reason) => setDraft((d) => ({ ...d, reason }))}
            onDetail={(detail) => setDraft((d) => ({ ...d, detail }))}
          />
        </div>
        {desktop && <EgresoAside {...summary} />}
      </div>
      {!desktop && <EgresoFooter {...summary} />}

      {askRepeat && (
        <ConfirmDialog
          title="¿Registrar de nuevo?"
          description="Es posible que el egreso anterior ya se haya registrado. Si lo registrás otra vez, el stock puede descontarse dos veces."
          confirmLabel="Registrar igual"
          cancelLabel="Revisar primero"
          onConfirm={() => {
            setAskRepeat(false)
            send()
          }}
          onCancel={() => setAskRepeat(false)}
        />
      )}
      {guard.blocked && (
        <ConfirmDialog
          title="¿Salir sin confirmar?"
          description="Tenés productos en la lista del egreso que todavía no se descontaron."
          confirmLabel="Salir"
          cancelLabel="Seguir cargando"
          onConfirm={() => {
            discard()
            guard.leave()
          }}
          onCancel={guard.stay}
        />
      )}
    </div>
  )
}
