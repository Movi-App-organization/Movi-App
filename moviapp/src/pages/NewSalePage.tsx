import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronLeft, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Reveal } from '../components/ui/Reveal'
import { readInsufficientStock, readTotalChanged } from '../lib/apiErrors'
import { getErrorMessage } from '../lib/errorMessage'
import { isUnconfirmed } from '../lib/saveFeedback'
import { ConfirmPanel } from '../features/sales/new/ConfirmPanel'
import type { Block, Failure } from '../features/sales/new/ConfirmPanel'
import { CustomerDelivery } from '../features/sales/new/CustomerDelivery'
import { BackorderDialog } from '../features/sales/new/BackorderDialog'
import { PaymentsPanel } from '../features/sales/new/PaymentsPanel'
import { SaleDoneModal } from '../features/sales/new/SaleDoneModal'
import { EMPTY_SALE, isSaleEmpty, parseSaleDraft } from '../features/sales/new/saleDraft'
import type { SaleDraft } from '../features/sales/new/saleDraft'
import { SaleItems } from '../features/sales/new/SaleItems'
import {
  addSaleLine,
  applyPrices,
  canToggleBackorder,
  computePayment,
  computeTotals,
  customerSchema,
  deliveryUnits,
  isOverStock,
  lineKey,
  lineName,
  normalizePhone,
  planAdd,
} from '../features/sales/new/saleMath'
import type { CustomerForm } from '../features/sales/new/saleMath'
import { SaleSearch } from '../features/sales/new/SaleSearch'
import { AnimatedMoney, GeneralDiscount, TotalsBreakdown } from '../features/sales/new/SaleTotals'
import { useCreateSale } from '../hooks/useCreateSale'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useStockDraft } from '../hooks/useStockDraft'
import { useToast } from '../components/ui/useToast'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import type { Discount, SaleLine, SaleReceipt, SaleVariant } from '../types/sales'
import { formatMoney, formatShortDateTime } from '../utils/format'
import { getPendingLabel } from '../utils/sales'


function SaleScreen({ onRestart }: { onRestart: () => void }) {
  const navigate = useNavigate()
  const desktop = useIsDesktop()
  const { session } = useAuth()
  const [draft, setDraft, discard] = useStockDraft<SaleDraft>('venta', EMPTY_SALE, parseSaleDraft, isSaleEmpty)
  const createSale = useCreateSale()
  const toast = useToast()
  const searchRef = useRef<HTMLInputElement>(null)

  const [receipt, setReceipt] = useState<SaleReceipt | null>(null)
  // Variante sin stock disponible que espera la confirmación para agregarse por encargo.
  const [ask, setAsk] = useState<SaleVariant | null>(null)
  const [lastAdded, setLastAdded] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [stockChanged, setStockChanged] = useState(false)
  // Cambió el precio de algún producto mientras se armaba la venta (409 TOTAL_CHANGED).
  const [priceChanged, setPriceChanged] = useState(false)
  // Un intento se cortó sin respuesta: pudo registrarse. El próximo intento pide confirmación.
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [askRepeat, setAskRepeat] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [startedAt] = useState(() => new Date())

  const { items: lines, general, delivery, payments, step } = draft
  const patch = (p: Partial<SaleDraft>) => setDraft((d) => ({ ...d, ...p }))

  // Cliente: react-hook-form + zod. Los valores se copian al borrador para sobrevivir a una recarga.
  const form = useForm<CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: draft.customer,
    mode: 'onSubmit',
  })
  const { register, handleSubmit, control, formState } = form
  useEffect(() => {
    return form.subscribe({
      formState: { values: true },
      callback: ({ values }) => setDraft((d) => ({ ...d, customer: { name: values.name ?? '', phone: values.phone ?? '' } })),
    })
  }, [form, setDraft])
  const cv = useWatch({ control })
  const customerOk = customerSchema.safeParse({ name: cv.name ?? '', phone: cv.phone ?? '' }).success

  const totals = computeTotals(lines, general)
  const payment = computePayment(totals.total, payments)
  const hasOver = lines.some(isOverStock)
  const units = deliveryUnits(lines)
  const allBackorder = lines.length > 0 && units.normal === 0
  // Estado de entrega con el que va a quedar la venta.
  const saleDelivery = allBackorder ? 'pending' : units.backorder > 0 && delivery === 'delivered' ? 'partial' : delivery
  const pendingLabel =
    lines.length > 0
      ? getPendingLabel({ paymentStatus: payment.status, deliveryStatus: saleDelivery, balance: payment.rest, isBackorder: allBackorder })
      : null

  // Qué impide confirmar (el primero que aplique), en el orden del diseño.
  const other: Block =
    lines.length === 0
      ? { text: 'Agregá al menos un producto.', danger: false }
      : hasOver
        ? { text: 'Corregí las cantidades marcadas en rojo.', danger: true }
        : payment.over > 0
          ? { text: 'Los cobros superan el total.', danger: true }
          : null
  const block: Block = other ?? (customerOk ? null : { text: 'Completá nombre y teléfono del cliente.', danger: false })

  const dirty = lines.length > 0 && !receipt && !leaving
  const guard = useUnsavedGuard(dirty, (p) => p.startsWith('/ingreso'))

  useEffect(() => {
    if (leaving) navigate('/')
  }, [leaving, navigate])

  // Desktop: el foco arranca en el buscador (lector de código de barras).
  useEffect(() => {
    if (desktop) searchRef.current?.focus()
  }, [desktop])

  const addLine = (v: SaleVariant, isBackorder: boolean) => {
    setLastAdded(lineKey({ variantId: v.variantId, isBackorder }))
    createSale.reset()
    setDraft((d) => ({ ...d, items: addSaleLine(d.items, v, isBackorder) }))
  }

  const add = (v: SaleVariant) => {
    const plan = planAdd(lines, v)
    if (plan === 'ask') setAsk(v)
    else addLine(v, plan === 'backorder')
  }

  const confirmBackorder = () => {
    if (!ask) return
    addLine(ask, true)
    toast.show(`1 × ${lineName(ask)} agregada por encargo`)
    setAsk(null)
  }

  const onLines = (fn: (l: SaleDraft['items']) => SaleDraft['items']) => {
    createSale.reset()
    setDraft((d) => ({ ...d, items: fn(d.items) }))
  }
  const onLine = (line: SaleLine, change: Partial<SaleLine>) =>
    onLines((cur) => cur.map((l) => (lineKey(l) === lineKey(line) ? { ...l, ...change } : l)))

  // Pasar de lo que hay en stock ofrece sumar el resto por encargo.
  const changeQuantity = (line: SaleLine, n: number) => {
    if (!line.isBackorder && n > line.quantity && n > line.stock) setAsk(line)
    else onLine(line, { quantity: Math.max(1, n) })
  }

  const doConfirm = (values: CustomerForm) => {
    const name = values.name.trim()
    setStockChanged(false)
    setPriceChanged(false)
    createSale.mutate(
      {
        lines,
        general,
        customer: { name, phone: normalizePhone(values.phone) },
        deliveryStatus: allBackorder ? 'pending' : delivery,
        payments: payments.filter((p) => p.amount > 0).map((p) => ({ method: p.method, amount: p.amount })),
      },
      {
        // El borrador se borra solo con éxito confirmado (o al cancelar).
        onSuccess: (done) => {
          setUnconfirmed(false)
          setReceipt(done)
          discard()
        },
        onError: (err) => {
          if (isUnconfirmed(err)) {
            setUnconfirmed(true)
            return
          }
          // 409 TOTAL_CHANGED: precios nuevos en las filas, cobros intactos; hay que confirmar otra vez.
          const changed = readTotalChanged(err)
          if (changed) {
            setPriceChanged(true)
            setDraft((d) => ({ ...d, items: applyPrices(d.items, changed.prices) }))
            return
          }
          // 409 INSUFFICIENT_STOCK: se actualiza el disponible de la fila y se vuelve al pedido.
          const conflicts = readInsufficientStock(err)
          if (conflicts.length === 0) return
          setStockChanged(true)
          setDraft((d) => ({
            ...d,
            step: 'order',
            items: d.items.map((l) => {
              const c = conflicts.find((x) => String(x.variantId) === String(l.variantId))
              return c && !l.isBackorder ? { ...l, stock: c.available } : l
            }),
          }))
        },
      },
    )
  }

  // Intentar confirmar con datos del cliente incompletos muestra los errores (y sacude los campos).
  const attemptConfirm = () => {
    if (createSale.isPending || receipt || ask) return
    setAttempt((a) => a + 1)
    void handleSubmit((values) => {
      if (other) return
      if (unconfirmed) setAskRepeat(true)
      else doConfirm(values)
    })()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F2') return
      e.preventDefault()
      if (desktop || step === 'payment') attemptConfirm()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const askCancel = () => (isSaleEmpty(draft) ? setLeaving(true) : setCancelOpen(true))

  const failure: Failure = !createSale.isError ? 'none' : stockChanged ? 'stock' : priceChanged ? 'total' : 'generic'
  const failureMessage =
    priceChanged
      ? // El total que se muestra es el de la pantalla con los precios nuevos (los % se recalculan sobre ellos).
        `Cambió el precio de algún producto. El total nuevo es ${formatMoney(totals.total)}. Revisá los cobros y confirmá de nuevo.`
      : getErrorMessage(createSale.error)
  const readOnly = createSale.isPending

  const setGeneral = (d: Discount) => patch({ general: d })
  const search = <SaleSearch inputRef={searchRef} onPick={add} />
  const items = (
    <SaleItems
      lines={lines}
      units={totals.units}
      lastAdded={lastAdded}
      onQuantity={changeQuantity}
      onDiscount={(line, d) => onLine(line, { discount: d })}
      onRemove={(line) => onLines((cur) => cur.filter((l) => lineKey(l) !== lineKey(line)))}
      onToggleBackorder={(line) => {
        if (canToggleBackorder(lines, line)) onLine(line, { isBackorder: !line.isBackorder })
      }}
    />
  )
  const customer = (
    <CustomerDelivery
      idPrefix={desktop ? 'vd' : 'vm'}
      register={register}
      errors={formState.errors}
      attempt={attempt}
      delivery={delivery}
      onDelivery={(d) => patch({ delivery: d })}
      units={units}
      showTitle={desktop}
    />
  )
  const paymentsPanel = (
    <PaymentsPanel
      idPrefix={desktop ? 'vd' : 'vm'}
      rows={payments}
      payment={payment}
      total={totals.total}
      hasItems={lines.length > 0}
      showTotal={!desktop}
      onChange={(rows) => patch({ payments: rows })}
    />
  )
  const confirmPanel = (
    <ConfirmPanel pendingLabel={pendingLabel} block={block} failure={failure} message={failureMessage} saving={readOnly} desktop={desktop} onConfirm={attemptConfirm} />
  )

  return (
    <div className="flex flex-col md:gap-5">
      {/* Mobile: header propio (volver/cerrar · título · buscador en el paso 1). */}
      <header className="sticky top-0 z-20 flex flex-col gap-2.5 border-b border-border bg-surface px-4 pb-3.5 pt-2 md:hidden">
        <div className="-ml-2.5 flex items-center gap-1">
          {step === 'payment' ? (
            <button
              type="button"
              aria-label="Volver al pedido"
              onClick={() => patch({ step: 'order' })}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
            >
              <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Cancelar venta"
              onClick={askCancel}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
            >
              <X className="h-[22px] w-[22px]" aria-hidden />
            </button>
          )}
          <h1 className="flex-1 text-[17px] font-bold text-text">{step === 'payment' ? 'Cobro y cliente' : 'Nueva venta'}</h1>
        </div>
        {!desktop && step === 'order' && search}
      </header>

      {/* Desktop */}
      <Reveal as="header" index={0} className="hidden items-center justify-between gap-4 md:flex">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Nueva venta</h1>
          <p className="mt-1 text-body-sm tabular-nums text-text-muted">
            Vendedor: {session?.user.name ?? '—'} · {formatShortDateTime(startedAt)}
          </p>
        </div>
        <Button variant="ghost" className="text-danger-700 hover:bg-danger-50" icon={<X className="h-[18px] w-[18px]" aria-hidden />} onClick={askCancel}>
          Cancelar venta
        </Button>
      </Reveal>

      {desktop ? (
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-4">
            <Reveal index={1} className="relative z-30">{search}</Reveal>
            <Reveal index={2}>{items}</Reveal>
            <Reveal index={3} className="rounded-card border border-border bg-surface p-5 shadow-sh-1">
              {customer}
            </Reveal>
          </div>
          <Reveal
            as="section"
            aria-label="Totales y cobro"
            index={2}
            className="flex min-w-0 flex-[1_1_340px] flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-sh-1 md:sticky md:top-7"
          >
            <GeneralDiscount totals={totals} general={general} onGeneral={setGeneral} />
            <TotalsBreakdown totals={totals} />
            <div className="border-t border-ink-100 pt-4">{paymentsPanel}</div>
            <div className="border-t border-ink-100 pt-4">{confirmPanel}</div>
          </Reveal>
        </div>
      ) : step === 'order' ? (
        <>
          <div className="flex flex-col gap-3 p-4 pb-44">
            {items}
            {lines.length > 0 && (
              <div className="rounded-[14px] border border-border bg-surface p-3.5">
                <GeneralDiscount totals={totals} general={general} onGeneral={setGeneral} />
              </div>
            )}
          </div>
          <footer className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2.5 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-ink-600">Total</span>
              <AnimatedMoney value={totals.total} className="text-[22px] font-extrabold" />
            </div>
            <Button size="lg" className="cta-up w-full" disabled={lines.length === 0 || hasOver} onClick={() => patch({ step: 'payment' })}>
              Continuar al cobro
            </Button>
            {hasOver && <p className="text-center text-[12.5px] text-danger-700">Corregí las cantidades marcadas en rojo.</p>}
          </footer>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-3 p-4 pb-72">
            <div className="rounded-[14px] border border-border bg-surface p-3.5">{customer}</div>
            <div className="rounded-[14px] border border-border bg-surface p-3.5">{paymentsPanel}</div>
          </div>
          <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3">
            {confirmPanel}
          </footer>
        </>
      )}

      {ask && <BackorderDialog name={lineName(ask)} inStock={ask.stock} onConfirm={confirmBackorder} onCancel={() => setAsk(null)} />}

      {receipt && (
        <SaleDoneModal
          receipt={receipt}
          onNew={() => {
            onRestart()
          }}
        />
      )}

      {cancelOpen && (
        <ConfirmDialog
          title="¿Descartar esta venta?"
          description={
            lines.length > 0
              ? `Se ${lines.length === 1 ? 'pierde el producto cargado' : `pierden los ${lines.length} productos cargados`}. No se registra ningún movimiento.`
              : 'Se pierden los datos cargados. No se registra ningún movimiento.'
          }
          confirmLabel="Descartar venta"
          cancelLabel="Seguir vendiendo"
          onConfirm={() => {
            discard()
            setCancelOpen(false)
            setLeaving(true)
          }}
          onCancel={() => setCancelOpen(false)}
        />
      )}

      {askRepeat && (
        <ConfirmDialog
          title="¿Registrar de nuevo?"
          description="Es posible que la venta anterior ya se haya registrado. Si la registrás otra vez, el stock se descuenta dos veces."
          confirmLabel="Registrar igual"
          cancelLabel="Revisar primero"
          onConfirm={() => {
            setAskRepeat(false)
            void handleSubmit((values) => doConfirm(values))()
          }}
          onCancel={() => setAskRepeat(false)}
        />
      )}

      {guard.blocked && (
        <ConfirmDialog
          title="¿Salir sin confirmar?"
          description="Tenés productos en la venta que todavía no se confirmaron."
          confirmLabel="Salir"
          cancelLabel="Seguir vendiendo"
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

export function NewSalePage() {
  // "Nueva venta" remonta la pantalla: borrador y formulario vuelven a cero.
  const [run, setRun] = useState(0)
  return <SaleScreen key={run} onRestart={() => setRun((r) => r + 1)} />
}
