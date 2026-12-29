import { ChevronLeft, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ButtonLink } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Reveal } from '../components/ui/Reveal'
import { extraPerUnit, extrasTotal, hasExtraError } from '../features/stock/ingreso/extras'
import { IngresoExtras } from '../features/stock/ingreso/IngresoExtras'
import { IngresoFooter, IngresoAside } from '../features/stock/ingreso/IngresoSummary'
import { IngresoList } from '../features/stock/ingreso/IngresoList'
import { IngresoPayments } from '../features/stock/ingreso/IngresoPayments'
import { GOODS_ID, paidNow, payError, payRows } from '../features/stock/ingreso/purchasePay'
import { IngresoPrices } from '../features/stock/ingreso/IngresoPrices'
import {
  addInLine,
  buildStockInPayload,
  costError,
  EMPTY_IN,
  fillCurrent,
  isInEmpty,
  parseInDraft,
  patchInLine,
  priceError,
  toInLine,
  totalCost,
  withSuggested,
} from '../features/stock/ingreso/stockIn'
import type { InDraft, InStep } from '../features/stock/ingreso/stockIn'
import { removeLine, setQuantity, totalUnits } from '../features/stock/shared/stockLines'
import { CreateInlineLink, VariantSearch } from '../features/stock/shared/VariantSearch'
import { useBusinessSettings } from '../hooks/useBusinessSettings'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useStockDraft } from '../hooks/useStockDraft'
import { useStockIn } from '../hooks/useStockIn'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import { getErrorMessage } from '../lib/errorMessage'
import { isUnconfirmed } from '../lib/saveFeedback'
import { getProduct } from '../services/products-service'
import { searchVariants } from '../services/stock-service'
import type { PayDraft, StockInLine, VariantResult } from '../types/stock'

export function StockInPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const desktop = useIsDesktop()
  const [params, setParams] = useSearchParams()
  // Viene de una venta sin stock: se ofrece volver (la venta quedó guardada en su borrador).
  const [backToSale] = useState(() => params.get('volver') === 'venta')
  const createUrl = `/productos/nuevo?volver=ingreso${backToSale ? '&desde=venta' : ''}`
  const [draft, setDraft, discard] = useStockDraft<InDraft>('ingreso', EMPTY_IN, parseInDraft, isInEmpty)
  const lines = draft.items
  const step = draft.step
  const extras = draft.extras
  const units = totalUnits(lines)
  const perUnit = extraPerUnit(extras, units)
  const goods = totalCost(lines)
  // Sin porcentaje (cargando o con error) se ven los precios actuales; el error se avisa en el paso 2.
  const settings = useBusinessSettings()
  const priced = withSuggested(lines, perUnit, settings.data?.suggestedMarkup ?? 0)
  const extrasSum = extrasTotal(extras)
  const pays = payRows(goods, draft.goodsPay, extras)
  const setPay = (id: string, pay: PayDraft) =>
    setDraft((d) =>
      id === GOODS_ID ? { ...d, goodsPay: pay } : { ...d, extras: d.extras.map((e) => (e.id === id ? { ...e, pay } : e)) },
    )
  const setLines = (fn: (l: StockInLine[]) => StockInLine[]) => setDraft((d) => ({ ...d, items: fn(d.items) }))
  const [showErrors, setShowErrors] = useState(false)
  const goStep = (next: InStep) => {
    setShowErrors(false)
    setDraft((d) => ({ ...d, step: next }))
    window.scrollTo({ top: 0 })
  }
  const [lastAdded, setLastAdded] = useState<string | null>(null)
  const [cancelAsk, setCancelAsk] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [notice, setNotice] = useState('')
  // Un intento se cortó sin respuesta: pudo registrarse. El próximo intento pide confirmación.
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [askRepeat, setAskRepeat] = useState(false)
  const [prefill, setPrefill] = useState('')
  const stockIn = useStockIn()
  const confirmed = stockIn.data

  const dirty = !isInEmpty(draft) && !confirmed && !leaving
  // Ir a crear un producto no pierde nada: el borrador queda en sessionStorage.
  const guard = useUnsavedGuard(dirty, (p) => p.startsWith('/productos/nuevo') || p === '/ventas/nueva')

  useEffect(() => {
    if (leaving) navigate('/', { replace: true })
  }, [leaving, navigate])

  // --- Vueltas: ?nuevo=<id> (variantes recién creadas) y ?producto=<id> (desde el detalle) ---
  const handled = useRef<string | null>(null)
  const nuevo = params.get('nuevo')
  const producto = params.get('producto')
  useEffect(() => {
    const key = nuevo ? `n:${nuevo}` : producto ? `p:${producto}` : null
    if (!key || handled.current === key) return
    handled.current = key
    const id = (nuevo ?? producto) as string
    setParams({}, { replace: true })
    void qc
      .fetchQuery({ queryKey: ['product', id], queryFn: () => getProduct(id), staleTime: 0 })
      .then((p) => {
        if (!p) throw new Error('not found')
        if (nuevo) {
          setDraft((d) => {
            const attrs = p.attributes
            const fresh = p.variants
              .filter((v) => !d.items.some((l) => String(l.variantId) === String(v.id)))
              .map((v) =>
                toInLine(
                  {
                    variantId: v.id,
                    productName: p.name,
                    label: attrs.map((a) => v.values[a.name]).filter(Boolean).join(' · '),
                    code: v.code,
                    stock: v.stock,
                    cost: v.cost,
                    price: v.price,
                  },
                  true,
                ),
              )
            return { ...d, items: [...fresh, ...d.items], step: 1 }
          })
          setLastAdded(null)
        } else {
          setPrefill(p.name)
        }
      })
      .catch((err) => setNotice(getErrorMessage(err, 'No pudimos traer el producto. Buscalo con el buscador.')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nuevo, producto])

  // Un borrador de antes de los costos: se traen los actuales, una sola vez.
  useEffect(() => {
    const missing = lines.filter((l) => l.cost === undefined)
    if (missing.length === 0) return
    void Promise.all(
      missing.map((l) =>
        qc.fetchQuery({ queryKey: ['variants', l.code], queryFn: () => searchVariants(l.code), staleTime: 0 }).catch(() => []),
      ),
    ).then((found) => setLines((cur) => fillCurrent(cur, found.flat())))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const add = useCallback((v: VariantResult) => {
    setNotice('')
    setLastAdded(String(v.variantId))
    setLines((cur) => addInLine(cur, v))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = () => {
    stockIn.mutate(
      buildStockInPayload(priced, extras, draft),
      {
        // El borrador se borra solo con éxito confirmado (o al cancelar).
        onSuccess: () => {
          discard()
          setUnconfirmed(false)
        },
        onError: (err) => isUnconfirmed(err) && setUnconfirmed(true),
      },
    )
  }

  const toPrices = () => {
    if (lines.length === 0) return
    if (lines.some(costError) || extras.some(hasExtraError)) return setShowErrors(true)
    goStep(2)
  }

  const finish = () => {
    if (lines.length === 0 || stockIn.isPending) return
    if (priced.some((l) => costError(l) || priceError(l))) return setShowErrors(true)
    // Un pago de más no deja finalizar. El error ya se ve en la fila.
    if (pays.some((r) => payError(r.pay, r.total))) return
    if (unconfirmed) setAskRepeat(true)
    else send()
  }

  const summary = {
    count: lines.length,
    newCount: lines.filter((l) => l.isNew).length,
    units,
    step,
    goods,
    extras: extrasSum,
    due: goods + extrasSum - paidNow(pays),
    onContinue: toPrices,
    onBack: () => goStep(1),
    confirmed,
    saving: stockIn.isPending,
    error: stockIn.isError ? getErrorMessage(stockIn.error) : null,
    onFinish: finish,
    onCancel: () => (isInEmpty(draft) ? navigate('/') : setCancelAsk(true)),
  }

  const stepLabel = step === 1 ? 'Paso 1 de 2 · Productos y costos' : 'Paso 2 de 2 · Precios y pagos'
  const readOnly = Boolean(confirmed) || stockIn.isPending

  const search = confirmed || step === 2 ? null : (
    <VariantSearch
      key={prefill}
      actionLabel="Sumar"
      stockLabel="Stock"
      placeholder={desktop ? 'Buscá por código o referencia, o escaneá la etiqueta' : 'Buscá o escaneá un producto'}
      initialQuery={prefill}
      onPick={add}
      createLink={<CreateInlineLink to={createUrl} />}
    />
  )

  return (
    <div className="flex flex-col md:gap-5">
      {/* Mobile: barra con volver, buscador y link a crear */}
      <header className="sticky top-0 z-20 flex flex-col gap-2.5 border-b border-border bg-surface px-4 pb-3.5 pt-2 md:hidden">
        <div className="-ml-2.5 flex items-center gap-1">
          <Link
            to="/"
            aria-label="Volver"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
          >
            <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
          </Link>
          <h1 className="flex-1 text-[17px] font-bold text-text">Compra de productos</h1>
        </div>
        {!desktop && search}
        <p className="text-[13px] font-medium text-text-muted">{stepLabel}</p>
        {!confirmed && step === 1 && (
          <Link to={createUrl} className="flex items-center gap-1.5 text-sm font-semibold text-primary-700">
            <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
            Crear producto nuevo sin salir
          </Link>
        )}
      </header>

      {/* Desktop */}
      <Reveal as="header" index={0} className="hidden flex-wrap items-end justify-between gap-4 md:flex">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Compra de productos</h1>
          <p className="mt-1 text-body-sm text-text-muted">
            Armá la lista de reposiciones y productos nuevos. Se confirma todo junto.
          </p>
          <p className="mt-1 text-body-sm font-semibold text-ink-700">{stepLabel}</p>
        </div>
        {!confirmed && step === 1 && (
          <ButtonLink
            to={createUrl}
            variant="secondary"
            className="addc text-primary-700"
            icon={<Plus className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />}
          >
            Crear producto nuevo
          </ButtonLink>
        )}
      </Reveal>

      <div className="flex flex-wrap items-start gap-6 p-4 pb-72 md:p-0">
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-3.5 md:gap-4">
          {backToSale && (
            <Link to="/ventas/nueva" className="flex items-center gap-1.5 text-body-sm font-semibold text-primary-700">
              <ChevronLeft className="h-[18px] w-[18px]" aria-hidden />
              Volver a la venta
            </Link>
          )}
          {desktop && search && <Reveal index={1} className="relative z-30">{search}</Reveal>}
          {notice && (
            <p role="alert" className="rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-[13px] font-medium text-warning-700">
              {notice}
            </p>
          )}
          <Reveal index={2}>
            {step === 1 ? (
              <IngresoList
                lines={lines}
                perUnit={perUnit}
                lastAdded={lastAdded}
                readOnly={readOnly}
                showErrors={showErrors}
                onQuantity={(id, n) => setLines((cur) => setQuantity(cur, id, n))}
                onRemove={(id) => setLines((cur) => removeLine(cur, id))}
                onCost={(id, newCost) => setLines((cur) => patchInLine(cur, id, { newCost }))}
              />
            ) : (
              <IngresoPrices
                lines={priced}
                perUnit={perUnit}
                markup={settings.data?.suggestedMarkup ?? null}
                markupError={settings.data ? null : settings.error}
                onRetryMarkup={() => void settings.refetch()}
                readOnly={readOnly}
                showErrors={showErrors}
                onPrice={(id, newPrice) => setLines((cur) => patchInLine(cur, id, { newPrice }))}
                onSuggested={(id) => setLines((cur) => patchInLine(cur, id, { priceTouched: false }))}
                onAllSuggested={() => setLines((cur) => cur.map((l) => ({ ...l, priceTouched: false })))}
              />
            )}
          </Reveal>
          {step === 1 && (
            <Reveal index={3}>
              <IngresoExtras
                extras={extras}
                units={units}
                showErrors={showErrors}
                onChange={(next) => setDraft((d) => ({ ...d, extras: next }))}
              />
            </Reveal>
          )}
          {step === 2 && (
            <Reveal index={3}>
              <IngresoPayments
                supplier={draft.supplier}
                rows={pays}
                readOnly={readOnly}
                onSupplier={(supplier) => setDraft((d) => ({ ...d, supplier }))}
                onPay={setPay}
              />
            </Reveal>
          )}
        </div>
        {desktop && <IngresoAside {...summary} />}
      </div>
      {!desktop && <IngresoFooter {...summary} />}

      {cancelAsk && (
        <ConfirmDialog
          title="¿Cancelar la compra?"
          description="Se pierde todo lo que cargaste. No se registra ningún movimiento."
          confirmLabel="Cancelar compra"
          cancelLabel="Seguir cargando"
          onConfirm={() => {
            discard()
            setCancelAsk(false)
            setLeaving(true)
          }}
          onCancel={() => setCancelAsk(false)}
        />
      )}
      {askRepeat && (
        <ConfirmDialog
          title="¿Registrar de nuevo?"
          description="Es posible que la compra anterior ya se haya registrado. Si la registrás otra vez, el stock puede sumarse dos veces."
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
          description="Tenés una compra cargada que todavía no se registró."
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
