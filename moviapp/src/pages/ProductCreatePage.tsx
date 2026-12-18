import { useEffect, useReducer, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { ErrorState } from '../components/ui/ErrorState'
import { StepAttributes } from '../features/products/create/StepAttributes'
import { StepBasics } from '../features/products/create/StepBasics'
import { StepPricing } from '../features/products/create/StepPricing'
import { StepReview } from '../features/products/create/StepReview'
import type { CreateNotice, WizardSummary } from '../features/products/create/StepReview'
import { StepVariants } from '../features/products/create/StepVariants'
import { SummaryAside } from '../features/products/create/SummaryAside'
import { WizardFooter } from '../features/products/create/WizardFooter'
import { WizardHeader } from '../features/products/create/WizardHeader'
import { wizardReducer } from '../features/products/create/wizardReducer'
import { FormSkeleton } from '../features/products/form/FormSkeleton'
import { useCategories } from '../hooks/useCategories'
import { useCreateProduct } from '../hooks/useCreateProduct'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import { nowMs } from '../lib/clock'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../lib/errorMessage'
import { findRecentlyCreated, isUnconfirmed, refreshAfterUnconfirmed } from '../lib/saveFeedback'
import { getProduct, getProducts } from '../services/products-service'
import {
  buildCombos,
  buildCreatePayload,
  firstInvalidStep,
  INITIAL_WIZARD,
  parseQty,
  selectedCombos,
  validateStep,
  wizardHasData,
} from '../utils/product-form'

/** Solo la fecha de alta: alcanza para reconocer un producto creado hace poco. */
async function getProductSummary(id: number | string) {
  const product = await getProduct(String(id))
  return product ? { createdAt: product.createdAt } : null
}

function Wizard({
  categories,
  fromIngreso,
}: {
  categories: ReturnType<typeof useCategories>['categories']
  fromIngreso: boolean
}) {
  const navigate = useNavigate()
  // Si el alta viene del Ingreso, las unidades se registran con el ingreso (un solo movimiento).
  const withStock = !fromIngreso
  const [state, dispatch] = useReducer(wizardReducer, INITIAL_WIZARD)
  const [showErrors, setShowErrors] = useState(false)
  const [focusTick, setFocusTick] = useState(0)
  const create = useCreateProduct()
  const qc = useQueryClient()
  const created = create.data

  // Alta sin confirmar (se cortó la red): puede que el producto ya exista. Se lo busca en el listado.
  const attemptedAt = useRef(0)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [maybeCreated, setMaybeCreated] = useState<{ id: number | string } | 'checking' | null>(null)
  const [askRepeat, setAskRepeat] = useState(false)

  const guard = useUnsavedGuard(wizardHasData(state) && !created)

  const errors = showErrors ? validateStep(state, state.step, withStock) : {}
  const category = categories.find((c) => String(c.id) === state.categoryId)

  // Alta desde el Ingreso: al crear, se vuelve y la variante nueva entra a la lista.
  useEffect(() => {
    if (fromIngreso && created) navigate(`/ingreso?nuevo=${created.id}`, { replace: true })
  }, [fromIngreso, created, navigate])

  // Foco al primer campo con error tras un intento fallido de avanzar.
  useEffect(() => {
    if (focusTick === 0) return
    document.querySelector<HTMLElement>('[data-wizard] [aria-invalid="true"]')?.focus()
  }, [focusTick])

  const goto = (step: number) => {
    setShowErrors(false)
    create.reset()
    dispatch({ type: 'goto', step })
    window.scrollTo({ top: 0 })
  }

  const next = () => {
    if (Object.keys(validateStep(state, state.step, withStock)).length > 0) {
      setShowErrors(true)
      setFocusTick((t) => t + 1)
      return
    }
    goto(state.step + 1)
  }

  const invalidStep = firstInvalidStep(state, withStock)
  const send = () => {
    const payload = buildCreatePayload(state, withStock)
    attemptedAt.current = nowMs()
    setMaybeCreated(null)
    create.mutate(payload, {
      onSuccess: () => setUnconfirmed(false),
      onError: (err) => {
        if (!isUnconfirmed(err)) return
        setUnconfirmed(true)
        void checkCreated(payload.name)
      },
    })
  }

  const checkCreated = async (name: string) => {
    setMaybeCreated('checking')
    const id = await refreshAfterUnconfirmed(
      qc,
      [['products']],
      () =>
        findRecentlyCreated(name, attemptedAt.current, {
          search: async (q) => (await getProducts({ q, categoryId: null, stock: null })).items,
          detail: getProductSummary,
        }),
    )
    setMaybeCreated(id === null ? null : { id })
  }

  const confirm = () => {
    if (invalidStep !== null || create.isPending) return
    // Después de un alta sin confirmar, otro intento puede dejar el producto duplicado: se pide confirmación.
    if (unconfirmed) {
      setAskRepeat(true)
      return
    }
    send()
  }

  const notice: CreateNotice | null = unconfirmed
    ? maybeCreated === 'checking'
      ? { text: 'No pudimos confirmar si se guardó. Comprobando…' }
      : maybeCreated
        ? {
            text: 'Puede que ya se haya creado.',
            link: { to: `/productos/${maybeCreated.id}`, label: 'Ver producto' },
          }
        : { text: NOT_CONFIRMED_MESSAGE }
    : create.isError
      ? { text: getErrorMessage(create.error) }
      : null

  const combos = selectedCombos(state)
  const hasAttributes = buildCombos(state.attributes).length > 0 && state.attributes.some((a) => a.values.length > 0)
  const units = combos.reduce((sum, c) => sum + (parseQty(state.stocks[c.key] ?? '') ?? 0), 0)
  const anyStock = combos.some((c) => parseQty(state.stocks[c.key] ?? '') !== null)
  const summary: WizardSummary = {
    name: state.name.trim() || '—',
    category: category?.name ?? '—',
    attributes: state.attributes.length ? state.attributes.map((a) => a.name.trim() || '…').join(' · ') : '—',
    variants: String(hasAttributes ? combos.length : 1),
    units: anyStock ? String(units) : '—',
  }

  return (
    <div className="flex flex-col md:gap-5" data-wizard>
      <WizardHeader step={state.step} />

      <div className="flex flex-wrap items-start gap-6 p-4 pb-28 md:p-0 md:pb-0">
        <section
          aria-label={`Paso ${state.step} de 5`}
          className="flex min-w-0 flex-[3_1_560px] flex-col gap-5 md:rounded-card md:border md:border-border md:bg-surface md:p-6 md:shadow-sh-1"
        >
          <div key={state.step} className="contents">
            {state.step === 1 && (
              <StepBasics
                name={state.name}
                categoryId={state.categoryId}
                categories={categories}
                errors={errors}
                onName={(name) => dispatch({ type: 'setName', name })}
                onCategory={(categoryId) => dispatch({ type: 'setCategory', categoryId })}
              />
            )}
            {state.step === 2 && <StepAttributes attributes={state.attributes} errors={errors} dispatch={dispatch} />}
            {state.step === 3 && (
              <StepVariants state={state} errors={errors} dispatch={dispatch} />
            )}
            {state.step === 4 && (
              <StepPricing
                state={state}
               
                errors={errors}
                dispatch={dispatch}
                withStock={withStock}
              />
            )}
            {state.step === 5 && (
              <StepReview
                summary={summary}
                missing={invalidStep !== null}
                notice={notice}
                created={created}
                withStock={withStock}
              />
            )}
          </div>

          <WizardFooter
            step={state.step}
            created={created}
            confirmDisabled={invalidStep !== null}
            saving={create.isPending}
            onCancel={() => navigate('/productos')}
            onBack={() => goto(state.step - 1)}
            onNext={next}
            onConfirm={confirm}
          />
        </section>

        <SummaryAside summary={summary} withStock={withStock} />
      </div>

      {askRepeat && (
        <ConfirmDialog
          title="¿Guardar de nuevo?"
          description="Es posible que el producto ya se haya creado. Si guardás otra vez, puede quedar duplicado."
          confirmLabel="Guardar igual"
          cancelLabel="Revisar primero"
          confirmVariant="confirm"
          onConfirm={() => {
            setAskRepeat(false)
            send()
          }}
          onCancel={() => setAskRepeat(false)}
        />
      )}

      {guard.blocked && (
        <ConfirmDialog
          title="¿Salir sin guardar?"
          description="Si salís ahora, vas a perder los datos que cargaste del producto."
          confirmLabel="Salir"
          cancelLabel="Seguir cargando"
          onConfirm={guard.leave}
          onCancel={guard.stay}
        />
      )}
    </div>
  )
}

export function ProductCreatePage() {
  const fromIngreso = useSearchParams()[0].get('volver') === 'ingreso'
  const { categories, isLoading, error, refetch } = useCategories()

  if (isLoading) {
    return (
      <div className="p-4 md:p-0">
        <FormSkeleton />
      </div>
    )
  }
  if (error) {
    return (
      <div className="p-4 md:p-0">
        <Card>
          <ErrorState description={getErrorMessage(error, 'Revisá tu conexión e intentá de nuevo.')} onRetry={refetch} />
        </Card>
      </div>
    )
  }
  return <Wizard categories={categories} fromIngreso={fromIngreso} />
}
