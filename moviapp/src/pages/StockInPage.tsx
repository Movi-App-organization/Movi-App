import { ChevronLeft, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ButtonLink } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Reveal } from '../components/ui/Reveal'
import { IngresoFooter, IngresoAside } from '../features/stock/ingreso/IngresoSummary'
import { IngresoList } from '../features/stock/ingreso/IngresoList'
import { addOrIncrement, parseLines, removeLine, setQuantity, totalUnits } from '../features/stock/shared/stockLines'
import { CreateInlineLink, VariantSearch } from '../features/stock/shared/VariantSearch'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useStockDraft } from '../hooks/useStockDraft'
import { useStockIn } from '../hooks/useStockIn'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import { getErrorMessage } from '../lib/errorMessage'
import { isUnconfirmed } from '../lib/saveFeedback'
import { getProduct } from '../services/products-service'
import type { StockLine, VariantResult } from '../types/stock'

const CREATE_URL = '/productos/nuevo?volver=ingreso'

type Draft = { items: StockLine[] }
const EMPTY: Draft = { items: [] }
const parseDraft = (raw: unknown): Draft | null => {
  const items = parseLines((raw as { items?: unknown } | null)?.items)
  return items ? { items } : null
}
const isEmpty = (d: Draft) => d.items.length === 0

export function StockInPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const desktop = useIsDesktop()
  const [params, setParams] = useSearchParams()
  // Viene de una venta sin stock: se ofrece volver (la venta quedó guardada en su borrador).
  const [backToSale] = useState(() => params.get('volver') === 'venta')
  const [draft, setDraft, discard] = useStockDraft<Draft>('ingreso', EMPTY, parseDraft, isEmpty)
  const lines = draft.items
  const setLines = (fn: (l: StockLine[]) => StockLine[]) => setDraft((d) => ({ items: fn(d.items) }))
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

  const dirty = lines.length > 0 && !confirmed && !leaving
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
          setLines((cur) => {
            const attrs = p.attributes
            const fresh = p.variants
              .filter((v) => !cur.some((l) => String(l.variantId) === String(v.id)))
              .map<StockLine>((v) => ({
                variantId: v.id,
                productName: p.name,
                label: attrs.map((a) => v.values[a.name]).filter(Boolean).join(' · '),
                code: v.code,
                // El producto se creó sin stock: las unidades entran con este ingreso.
                stock: 0,
                quantity: 1,
                isNew: true,
              }))
            return [...fresh, ...cur]
          })
          setLastAdded(null)
        } else {
          setPrefill(p.name)
        }
      })
      .catch((err) => setNotice(getErrorMessage(err, 'No pudimos traer el producto. Buscalo con el buscador.')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nuevo, producto])

  const add = useCallback((v: VariantResult) => {
    setNotice('')
    setLastAdded(String(v.variantId))
    setLines((cur) => addOrIncrement(cur, v))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = () => {
    stockIn.mutate(
      { items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })) },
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

  const finish = () => {
    if (lines.length === 0 || stockIn.isPending) return
    if (unconfirmed) setAskRepeat(true)
    else send()
  }

  const summary = {
    count: lines.length,
    newCount: lines.filter((l) => l.isNew).length,
    units: totalUnits(lines),
    confirmed,
    saving: stockIn.isPending,
    error: stockIn.isError ? getErrorMessage(stockIn.error) : null,
    onFinish: finish,
    onCancel: () => (lines.length ? setCancelAsk(true) : navigate('/')),
  }

  const search = confirmed ? null : (
    <VariantSearch
      key={prefill}
      actionLabel="Sumar"
      stockLabel="Stock"
      placeholder={desktop ? 'Buscá por código o referencia, o escaneá la etiqueta' : 'Buscá o escaneá un producto'}
      initialQuery={prefill}
      onPick={add}
      createLink={<CreateInlineLink to={CREATE_URL} />}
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
          <h1 className="flex-1 text-[17px] font-bold text-text">Ingreso de productos</h1>
        </div>
        {!desktop && search}
        {!confirmed && (
          <Link to={CREATE_URL} className="flex items-center gap-1.5 text-sm font-semibold text-primary-700">
            <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
            Crear producto nuevo sin salir
          </Link>
        )}
      </header>

      {/* Desktop */}
      <Reveal as="header" index={0} className="hidden flex-wrap items-end justify-between gap-4 md:flex">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Ingreso de productos</h1>
          <p className="mt-1 text-body-sm text-text-muted">
            Armá la lista de reposiciones y productos nuevos. Se confirma todo junto.
          </p>
        </div>
        {!confirmed && (
          <ButtonLink
            to={CREATE_URL}
            variant="secondary"
            className="addc text-primary-700"
            icon={<Plus className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />}
          >
            Crear producto nuevo
          </ButtonLink>
        )}
      </Reveal>

      <div className="flex flex-wrap items-start gap-6 p-4 pb-44 md:p-0">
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
            <IngresoList
              lines={lines}
              lastAdded={lastAdded}
              readOnly={Boolean(confirmed) || stockIn.isPending}
              onQuantity={(id, n) => setLines((cur) => setQuantity(cur, id, n))}
              onRemove={(id) => setLines((cur) => removeLine(cur, id))}
            />
          </Reveal>
        </div>
        {desktop && <IngresoAside {...summary} />}
      </div>
      {!desktop && <IngresoFooter {...summary} />}

      {cancelAsk && (
        <ConfirmDialog
          title="¿Cancelar el ingreso?"
          description="Se pierde la lista que armaste. No se registra ningún movimiento."
          confirmLabel="Cancelar ingreso"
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
          description="Es posible que el ingreso anterior ya se haya registrado. Si lo registrás otra vez, el stock puede sumarse dos veces."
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
          description="Tenés productos en la lista del ingreso que todavía no se registraron."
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
