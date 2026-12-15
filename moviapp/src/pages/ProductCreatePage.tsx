import { useEffect, useReducer, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { ErrorState } from '../components/ui/ErrorState'
import { StepAttributes } from '../features/products/create/StepAttributes'
import { StepBasics } from '../features/products/create/StepBasics'
import { StepPricing } from '../features/products/create/StepPricing'
import { StepReview } from '../features/products/create/StepReview'
import type { WizardSummary } from '../features/products/create/StepReview'
import { StepVariants } from '../features/products/create/StepVariants'
import { SummaryAside } from '../features/products/create/SummaryAside'
import { WizardFooter } from '../features/products/create/WizardFooter'
import { WizardHeader } from '../features/products/create/WizardHeader'
import { wizardReducer } from '../features/products/create/wizardReducer'
import { FormSkeleton } from '../features/products/form/FormSkeleton'
import { useCategories } from '../hooks/useCategories'
import { useCreateProduct } from '../hooks/useCreateProduct'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import {
  buildCombos,
  buildCreatePayload,
  categoryPrefix,
  firstInvalidStep,
  INITIAL_WIZARD,
  parseQty,
  selectedCombos,
  validateStep,
  wizardHasData,
} from '../utils/product-form'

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
  const created = create.data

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
  const confirm = () => {
    if (invalidStep !== null || create.isPending) return
    create.mutate(buildCreatePayload(state, withStock))
  }

  const combos = selectedCombos(state)
  const hasAttributes = buildCombos(state.attributes).length > 0 && state.attributes.some((a) => a.values.length > 0)
  const units = combos.reduce((sum, c) => sum + (parseQty(state.stocks[c.key] ?? '') ?? 0), 0)
  const anyStock = combos.some((c) => parseQty(state.stocks[c.key] ?? '') !== null)
  const summary: WizardSummary = {
    name: state.name.trim() || '—',
    category: category?.name ?? '—',
    code: category ? `${categoryPrefix(category.name)}-###` : '—',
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
              <StepVariants state={state} categoryName={category?.name ?? ''} errors={errors} dispatch={dispatch} />
            )}
            {state.step === 4 && (
              <StepPricing
                state={state}
                categoryName={category?.name ?? ''}
                errors={errors}
                dispatch={dispatch}
                withStock={withStock}
              />
            )}
            {state.step === 5 && (
              <StepReview
                summary={summary}
                missing={invalidStep !== null}
                saveFailed={create.isError}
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
          <ErrorState onRetry={refetch} />
        </Card>
      </div>
    )
  }
  return <Wizard categories={categories} fromIngreso={fromIngreso} />
}
