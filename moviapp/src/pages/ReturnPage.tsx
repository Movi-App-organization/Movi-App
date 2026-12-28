import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronLeft } from 'lucide-react'
import { useEffect, useReducer, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { ButtonLink } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Reveal } from '../components/ui/Reveal'
import { ApiError } from '../lib/api'
import { getErrorMessage } from '../lib/errorMessage'
import { isUnconfirmed } from '../lib/saveFeedback'
import { isReturnExceeded } from '../services/returns-service'
import { readInactiveBlock, readInsufficientStock } from '../lib/apiErrors'
import { InactiveProductLinks } from '../features/products/InactiveProductLinks'
import { ReasonCard } from '../features/returns/ReasonCard'
import { ResolutionCard } from '../features/returns/ResolutionCard'
import { ReturnDoneModal } from '../features/returns/ReturnDoneModal'
import type { ReturnReceipt } from '../features/returns/ReturnDoneModal'
import { ReturnLines } from '../features/returns/ReturnLines'
import { buildReason, computeReturn, isSettled, reasonSchema, saleHasDiscount, splitPayments } from '../features/returns/returnMath'
import type { ReasonForm } from '../features/returns/returnMath'
import { INITIAL_RETURN, returnReducer } from '../features/returns/returnState'
import { ReturnConfirm, ReturnSummaryBody } from '../features/returns/ReturnSummary'
import type { ReturnBlock, ReturnFailure } from '../features/returns/ReturnSummary'
import { SaleNotSettledNotice } from '../features/returns/SaleNotSettledNotice'
import { SalePicker } from '../features/returns/SalePicker'
import { useCreateReturn } from '../hooks/useCreateReturn'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useRecentSales } from '../hooks/useRecentSales'
import { useSale } from '../hooks/useSale'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import type { ReturnReason, SaleSummary } from '../types/returns'
import { formatMoney } from '../utils/format'
import { methodLabel } from '../features/sales/new/saleMath'

function ReturnScreen({ onRestart }: { onRestart: () => void }) {
  const navigate = useNavigate()
  const desktop = useIsDesktop()
  const [s, dispatch] = useReducer(returnReducer, INITIAL_RETURN)
  const createReturn = useCreateReturn()

  const [query, setQuery] = useState('')
  const debounced = useDebouncedValue(query, 250)
  const recent = useRecentSales(debounced)
  const saleQuery = useSale(s.saleId)
  const sale = saleQuery.data
  // Venta elegida que resultó no saldada (por detalle o por un 409 del servidor).
  const unsettled: SaleSummary | null = s.notSettled ?? (sale && !isSettled(sale) ? sale : null)
  const active = sale && isSettled(sale) ? sale : undefined

  const [receipt, setReceipt] = useState<ReturnReceipt | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [stockChanged, setStockChanged] = useState(false)
  const [exceeded, setExceeded] = useState<string | null>(null)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [askRepeat, setAskRepeat] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [exitAsk, setExitAsk] = useState(false)

  // Motivo + detalle: react-hook-form + zod.
  const form = useForm<ReasonForm>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: '', detail: '' }, mode: 'onSubmit' })
  const rv = useWatch({ control: form.control })
  const reasonValues = { reason: rv.reason ?? '', detail: rv.detail ?? '' }
  const reasonOk = reasonSchema.safeParse(reasonValues).success

  const exchange = s.resolution === 'exchange'
  const totals = computeReturn({ sale: active ?? null, qty: s.qty, exchange, replacement: s.replacement, keepDiscount: s.keepDiscount })
  const split = splitPayments(totals.charge, s.payments)
  const overStock = exchange && s.replacement.some((r) => r.quantity > r.stock)

  // Qué impide confirmar (el primero que aplica, en el orden del diseño).
  const blockFor = (reasonReady: boolean): ReturnBlock => {
    if (!active) return { text: 'Elegí una venta pagada y entregada.', danger: false }
    if (totals.units === 0) return { text: 'Elegí al menos una unidad para devolver.', danger: false }
    if (!reasonReady) return { text: 'Falta el motivo.', danger: false }
    if (exchange && s.replacement.length === 0) return { text: 'Agregá el producto de reemplazo.', danger: false }
    if (overStock) return { text: 'Corregí las cantidades marcadas en rojo.', danger: true }
    if (exchange && split.over > 0) return { text: 'Los cobros superan la diferencia.', danger: true }
    return null
  }
  const block = blockFor(reasonOk)

  const dirty = Boolean(active) && (totals.units > 0 || s.replacement.length > 0) && !receipt && !leaving
  const guard = useUnsavedGuard(dirty)
  useEffect(() => {
    if (leaving) navigate('/')
  }, [leaving, navigate])

  const doConfirm = (values: ReasonForm) => {
    if (!active) return
    setStockChanged(false)
    setExceeded(null)
    const items = Object.entries(s.qty)
      .filter(([, q]) => q > 0)
      .map(([key, quantity]) => ({
        variantId: active.lines.find((l) => String(l.variantId) === key)!.variantId,
        quantity,
        damaged: s.damaged[key] ?? false,
      }))
    const refunding = totals.refund > 0
    const payments = s.payments.filter((p) => p.amount > 0).map((p) => ({ method: p.method, amount: p.amount }))
    const preview = { ...totals, paid: Math.min(split.paid, totals.charge) }
    createReturn.mutate(
      {
        saleId: active.id,
        items,
        reason: buildReason(values.reason as ReturnReason, values.detail),
        resolution: exchange ? 'exchange' : 'refund',
        refundMethod: refunding ? s.refundMethod : undefined,
        exchange: exchange
          ? {
              items: s.replacement.map((r) => ({ variantId: r.variantId, quantity: r.quantity })),
              payments: totals.charge > 0 ? payments : [],
              applyOriginalDiscount: s.keepDiscount && saleHasDiscount(active),
            }
          : undefined,
      },
      {
        onSuccess: (result) => {
          // Los montos finales son los que calculó la API; la previsualización solo sirvió hasta confirmar.
          setUnconfirmed(false)
          const credit = result.credit ?? preview.credit
          const net = result.replacementNet ?? preview.replacementNet
          const discount = exchange ? Math.max(0, preview.replacementSubtotal - net) : 0
          const charged = result.collected ?? result.charged ?? preview.paid
          const refunded = result.refunded ?? preview.refund
          const lines = [{ label: `${preview.units} u. devueltas`, value: formatMoney(credit) }]
          if (exchange) lines.push({ label: 'Reemplazo', value: formatMoney(preview.replacementSubtotal) })
          if (discount > 0) lines.push({ label: 'Descuento heredado de lo devuelto', value: `−${formatMoney(discount)}` })
          if (exchange && (result.charged ?? preview.charge) > 0) lines.push({ label: 'Cobrado de la diferencia', value: formatMoney(charged) })
          if (refunded > 0) lines.push({ label: `Devuelto en ${methodLabel(s.refundMethod).toLowerCase()}`, value: formatMoney(refunded) })
          setReceipt({ result, saleNumber: active.number, exchange, lines })
        },
        onError: (err) => {
          // Sin respuesta (red/timeout): pudo guardarse. La devolución queda armada; el próximo intento pregunta.
          if (isUnconfirmed(err)) {
            setUnconfirmed(true)
            return
          }
          // Otra persona ya devolvió parte de la venta: se vuelve a pedir la venta y se rearma la selección.
          if (isReturnExceeded(err)) {
            setExceeded(getErrorMessage(err))
            dispatch({ type: 'pickSale', id: active.id })
            void saleQuery.refetch()
            return
          }
          if (err instanceof ApiError && err.status === 409 && err.code === 'SALE_NOT_SETTLED') {
            dispatch({ type: 'notSettled', sale: active })
            return
          }
          const conflicts = readInsufficientStock(err)
          if (conflicts.length === 0) return
          setStockChanged(true)
          dispatch({ type: 'syncReplacementStock', stock: Object.fromEntries(conflicts.map((c) => [String(c.variantId), c.available])) })
        },
      },
    )
  }

  // Intentar confirmar con el motivo incompleto muestra el error (y sacude el mensaje).
  const attemptConfirm = () => {
    if (createReturn.isPending || receipt) return
    setAttempt((a) => a + 1)
    void form.handleSubmit((values) => {
      if (blockFor(true)) return
      if (unconfirmed) setAskRepeat(true)
      else doConfirm(values)
    })()
  }

  const exit = () => (dirty ? setExitAsk(true) : setLeaving(true))
  // Algo dado de baja: la devolución queda armada y el producto se abre en otra pestaña.
  const inactive = createReturn.isError ? readInactiveBlock(createReturn.error) : null
  const failure: ReturnFailure = exceeded
    ? exceeded
    : createReturn.isError
      ? inactive
        ? (
            <>
              {inactive.message} <InactiveProductLinks products={inactive.products} newTab />
            </>
          )
        : stockChanged
        ? 'El stock del reemplazo cambió y no alcanza. Revisá las filas marcadas en rojo.'
        : getErrorMessage(createReturn.error)
      : null
  const pending = createReturn.isPending

  const pickSale = (row: SaleSummary) => {
    createReturn.reset()
    if (!isSettled(row)) return dispatch({ type: 'notSettled', sale: row })
    dispatch({ type: 'pickSale', id: row.id })
  }
  const clearSale = () => {
    createReturn.reset()
    form.reset()
    dispatch({ type: 'clearSale' })
  }

  const picker = (
    <SalePicker
      query={query}
      onQuery={setQuery}
      recent={recent.data}
      recentLoading={recent.isLoading}
      recentFetching={recent.isFetching}
      recentError={Boolean(recent.error)}
      onRetry={() => void recent.refetch()}
      onPick={pickSale}
      loadingId={saleQuery.isLoading ? s.saleId : null}
      selected={active}
      selectedLoading={saleQuery.isLoading}
      selectedError={Boolean(saleQuery.error) && !sale}
      onRetrySelected={() => void saleQuery.refetch()}
      notice={unsettled && <SaleNotSettledNotice sale={unsettled} />}
      onClear={s.saleId !== null || s.notSettled ? clearSale : null}
    />
  )
  const lines = (
    <ReturnLines
      sale={active}
      qty={s.qty}
      damaged={s.damaged}
      units={totals.units}
      onQty={(key, value) => {
        createReturn.reset()
        dispatch({ type: 'qty', key, value })
      }}
      onDamaged={(key, value) => dispatch({ type: 'damaged', key, value })}
    />
  )
  const reason = (
    <ReasonCard
      reason={reasonValues.reason}
      errors={form.formState.errors}
      attempt={attempt}
      register={form.register}
      setValue={form.setValue}
    />
  )
  const resolution = (
    <ResolutionCard
      sale={active}
      resolution={s.resolution}
      replacement={s.replacement}
      keepDiscount={s.keepDiscount}
      discountPreview={totals.discount}
      returnedCredit={totals.credit}
      returnedList={totals.listReturned}
      replacementParts={totals.replacementParts}
      onResolution={(value) => {
        createReturn.reset()
        dispatch({ type: 'resolution', value })
      }}
      onAdd={(variant) => {
        createReturn.reset()
        dispatch({ type: 'addReplacement', variant })
      }}
      onQty={(key, value) => {
        createReturn.reset()
        dispatch({ type: 'replacementQty', key, value })
      }}
      onRemove={(key) => dispatch({ type: 'removeReplacement', key })}
      onKeep={(value) => dispatch({ type: 'keepDiscount', value })}
    />
  )
  const summaryBody = (
    <ReturnSummaryBody
      idPrefix={desktop ? 'rd' : 'rm'}
      totals={totals}
      exchange={exchange}
      showDiscount={exchange && totals.discount > 0}
      payments={s.payments}
      refundMethod={s.refundMethod}
      onPayments={(rows) => dispatch({ type: 'payments', rows })}
      onRefundMethod={(value) => dispatch({ type: 'refundMethod', value })}
    />
  )
  const confirm = <ReturnConfirm exchange={exchange} block={block} failure={failure} saving={pending} onConfirm={attemptConfirm} />

  return (
    <div className="flex flex-col md:gap-5">
      <header className="sticky top-0 z-20 flex items-center gap-1 border-b border-border bg-surface px-4 pb-3 pt-2 md:hidden">
        <button
          type="button"
          aria-label="Salir"
          onClick={exit}
          className="-ml-2.5 flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
        >
          <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
        </button>
        <div>
          <h1 className="text-[17px] font-bold leading-tight text-text">Devolución o cambio</h1>
          <p className="text-[12.5px] text-text-muted">Solo ventas pagadas y entregadas</p>
        </div>
      </header>

      <Reveal as="header" index={0} className="hidden items-center justify-between gap-4 md:flex">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Devolución o cambio</h1>
          <p className="mt-1 text-body-sm text-text-muted">Solo sobre ventas pagadas y entregadas.</p>
        </div>
        <ButtonLink to="/" variant="ghost" className="text-ink-700 hover:bg-ink-100">
          Salir
        </ButtonLink>
      </Reveal>

      <div className="flex flex-wrap items-start gap-6 p-4 pb-56 md:p-0">
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-3.5 md:gap-4">
          <Reveal index={1}>{picker}</Reveal>
          <Reveal index={2}>{lines}</Reveal>
          <Reveal index={3}>{reason}</Reveal>
          <Reveal index={3}>{resolution}</Reveal>
          {!desktop && (
            <section aria-label="Resumen" className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-3.5 shadow-sh-1">
              <h2 className="text-base font-bold text-text">Resumen</h2>
              {summaryBody}
            </section>
          )}
        </div>
        {desktop && (
          <Reveal
            as="section"
            aria-label="Resumen"
            index={2}
            className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-sh-1 md:sticky md:top-7"
          >
            <h2 className="text-base font-bold text-text">Resumen</h2>
            {summaryBody}
            <div className="border-t border-ink-100 pt-4">{confirm}</div>
          </Reveal>
        )}
      </div>
      {!desktop && (
        <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3">{confirm}</footer>
      )}

      {askRepeat && (
        <ConfirmDialog
          title="¿Registrar de nuevo?"
          description="Es posible que la devolución anterior ya se haya registrado. Si la registrás otra vez, el stock se mueve dos veces."
          confirmLabel="Registrar igual"
          cancelLabel="Revisar primero"
          onConfirm={() => {
            setAskRepeat(false)
            void form.handleSubmit((values) => doConfirm(values))()
          }}
          onCancel={() => setAskRepeat(false)}
        />
      )}

      {receipt && <ReturnDoneModal receipt={receipt} onNew={onRestart} />}

      {exitAsk && (
        <ConfirmDialog
          title="¿Salir sin confirmar?"
          description="Cargaste una devolución que todavía no se registró."
          confirmLabel="Salir"
          cancelLabel="Seguir"
          onConfirm={() => {
            setExitAsk(false)
            setLeaving(true)
          }}
          onCancel={() => setExitAsk(false)}
        />
      )}
      {guard.blocked && (
        <ConfirmDialog
          title="¿Salir sin confirmar?"
          description="Cargaste una devolución que todavía no se registró."
          confirmLabel="Salir"
          cancelLabel="Seguir"
          onConfirm={guard.leave}
          onCancel={guard.stay}
        />
      )}
    </div>
  )
}

export function ReturnPage() {
  // "Otra devolución" remonta la pantalla: todo vuelve a cero.
  const [run, setRun] = useState(0)
  return <ReturnScreen key={run} onRestart={() => setRun((r) => r + 1)} />
}

