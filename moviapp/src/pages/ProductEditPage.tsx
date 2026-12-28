import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useMemo, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { DialogShell } from '../components/ui/DialogShell'
import { ErrorState } from '../components/ui/ErrorState'
import { Field } from '../components/ui/Field'
import { inputClass } from '../components/ui/fieldStyles'
import { Reveal } from '../components/ui/Reveal'
import { useToast } from '../components/ui/useToast'
import { variantBlockMessage, variantStockMessage } from '../features/products/deactivation'
import { AddedVariants } from '../features/products/edit/AddedVariants'
import type { AddedRowErrors } from '../features/products/edit/AddedVariants'
import { EditHeader } from '../features/products/edit/EditHeader'
import { EditVariants } from '../features/products/edit/EditVariants'
import { ReasonField } from '../features/products/edit/ReasonField'
import {
  additionProblem,
  buildUpdatePayload,
  diffChanges,
  initialValues,
  openBase,
  rebase,
  summarizeChanges,
} from '../features/products/edit/changes'
import { editSchema } from '../features/products/edit/editSchema'
import type { EditFormValues } from '../features/products/edit/editSchema'
import { CategoryField } from '../features/products/form/CategoryField'
import { FormSkeleton } from '../features/products/form/FormSkeleton'
import { SuccessMark } from '../features/products/form/SuccessMark'
import { ProductNotFound } from '../features/products/ProductNotFound'
import { PendingSalesList } from '../features/products/PendingSalesList'
import { ProductUnavailable } from '../features/products/ProductUnavailable'
import { useAttributes } from '../hooks/useAttributes'
import { useCategories } from '../hooks/useCategories'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useProduct } from '../hooks/useProduct'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import { useUpdateProduct } from '../hooks/useUpdateProduct'
import { readPendingDeliveries } from '../lib/apiErrors'
import type { PendingDelivery } from '../lib/apiErrors'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../lib/errorMessage'
import { findSavedEdit, isUnconfirmed, refreshAfterUnconfirmed } from '../lib/saveFeedback'
import { NewValueError } from '../services/attributes-service'
import { getProduct, VariantHasStockError } from '../services/products-service'
import type { Category, UpdatedProduct } from '../types/product-form'
import type { ProductDetail } from '../types/products'
import { formatDateTime } from '../utils/format'

type Notice = { text: string; link?: { to: string; label: string }; sales?: PendingDelivery[] }

function SaveNotice({ notice, className = '' }: { notice: Notice; className?: string }) {
  return (
    <>
      <p role="alert" className={`text-[13px] font-medium text-danger-700 ${className}`}>
        {notice.text}
        {notice.link && (
          <>
            {' '}
            <Link to={notice.link.to} className="font-semibold underline">
              {notice.link.label}
            </Link>
          </>
        )}
      </p>
      <PendingSalesList sales={notice.sales ?? []} newTab />
    </>
  )
}

function ReasonSheet({
  summary,
  error,
  shakeKey,
  saving,
  notice,
  reasonProps,
  onSave,
  onClose,
}: {
  summary: string[]
  error?: string
  shakeKey: number
  saving: boolean
  notice: Notice | null
  reasonProps: ReturnType<ReturnType<typeof useForm<EditFormValues>>['register']>
  onSave: () => void
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <DialogShell labelledBy={titleId} closeLabel="Cerrar" onClose={onClose} busy={saving} variant="mobile-sheet" gap="gap-3.5">
      <p id={titleId} className="text-h2 font-bold text-text">
        ¿Por qué cambiás el producto?
      </p>
      <ul className="m-0 list-none p-0 text-sm text-ink-600">
        {summary.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <ReasonField {...reasonProps} error={error} shakeKey={shakeKey} placeholder="Ej.: aumento de proveedor" />
      {notice && <SaveNotice notice={notice} />}
      <Button size="lg" onClick={onSave} loading={saving}>
        Guardar
      </Button>
      <Button variant="secondary" size="lg" onClick={onClose} disabled={saving}>
        Seguir editando
      </Button>
    </DialogShell>
  )
}

function EditForm({ product, categories }: { product: ProductDetail; categories: Category[] }) {
  const navigate = useNavigate()
  const desktop = useIsDesktop()
  const qc = useQueryClient()
  const { session } = useAuth()
  const id = String(product.id)
  const update = useUpdateProduct(id)
  const toast = useToast()
  const attributeCatalog = useAttributes()
  /** Problema de las variantes que impide guardar. */
  const [blockedSave, setBlockedSave] = useState<string | null>(null)
  const [sheet, setSheet] = useState(false)
  const [saved, setSaved] = useState<UpdatedProduct | null>(null)

  // Foto fija del producto al abrir: la diferencia de stock se calcula contra ella, no contra el
  // producto "vivo". Un refresco de fondo no la toca ni borra lo que el usuario escribió.
  const [base, setBase] = useState(() => openBase(product))
  const defaults = useMemo(() => initialValues(base), [base])

  // Guardado sin confirmar (red cortada): qué pasó al comprobarlo, y si el próximo guardado debe avisar.
  type Check = 'checking' | 'not-seen' | 'unreachable'
  const [check, setCheck] = useState<Check | null>(null)
  const [foundSaved, setFoundSaved] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [askRepeat, setAskRepeat] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, submitCount },
  } = useForm<EditFormValues>({
    resolver: zodResolver(editSchema),
    defaultValues: defaults,
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  })

  const addedRows = useFieldArray({ control, name: 'added' })
  const watched = useWatch({ control })
  const changes = useMemo(() => diffChanges(base.product, watched as Partial<EditFormValues>), [base, watched])
  const dirty = changes.count > 0
  const guard = useUnsavedGuard(dirty)

  const reasonErr = errors.reason?.message
  const variantErrors = (errors.variants ?? []) as { cost?: { message?: string }; price?: { message?: string }; stock?: { message?: string } }[]
  const flatVariantErrors = base.product.variants.map((_, i) => ({
    cost: variantErrors[i]?.cost?.message,
    price: variantErrors[i]?.price?.message,
    stock: variantErrors[i]?.stock?.message,
  }))

  const added = watched.added ?? []
  const reactivated = watched.reactivated ?? []
  const removed = base.product.variants.map((_, i) => Boolean(watched.variants?.[i]?.remove))
  const problems = added.map((_, i) => additionProblem(base.product, added, i, reactivated))
  const addedErrors: AddedRowErrors[] = added.map((_, i) => ({
    values: base.product.attributes.map((__, j) => errors.added?.[i]?.values?.[j]?.message),
    cost: errors.added?.[i]?.cost?.message,
    price: errors.added?.[i]?.price?.message,
  }))
  const activeAfter = removed.filter((x) => !x).length + reactivated.length + added.length
  // Cuenta el stock guardado (el de la foto), no el escrito en el formulario.
  const variantBlock = (i: number) => variantBlockMessage(base.product.variants[i].stock, activeAfter - 1)

  const removeVariant = (i: number) => {
    const message = variantBlock(i)
    if (message) return toast.show(message, 'info')
    // Lo escrito en esa fila se descarta: la baja no viaja junto con otros cambios.
    setValue(`variants.${i}`, { ...defaults.variants[i], remove: true }, { shouldDirty: true })
  }

  // La API dice que esa variante tiene stock: se actualiza su fila (y su marca de baja se saca),
  // sin tocar lo escrito en el resto.
  const refreshStock = (variantId: number | string, stock: number) => {
    void qc.invalidateQueries({ queryKey: ['product', id] })
    void qc.invalidateQueries({ queryKey: ['products'] })
    const i = base.product.variants.findIndex((v) => String(v.id) === String(variantId))
    if (i < 0) return
    const variants = base.product.variants.map((v, j) => (j === i ? { ...v, stock } : v))
    const next = { ...base, product: { ...base.product, variants } }
    setBase(next)
    setValue(`variants.${i}`, initialValues(next).variants[i], { shouldDirty: true })
  }

  // Vuelve a pedir el producto y mira su historial: si hay una edición posterior a la última conocida,
  // del mismo usuario y con el mismo motivo, el guardado llegó. Nunca se afirma que NO se guardó.
  const checkSaved = async (reason: string) => {
    setCheck('checking')
    const fresh = await refreshAfterUnconfirmed(qc, [['product', id], ['products']], () => getProduct(id))
    if (!fresh) {
      setCheck('unreachable')
      return
    }
    if (findSavedEdit(fresh.history, { lastKnownId: base.lastHistoryId, userId: session?.user.id ?? -1, reason })) {
      const next = openBase(fresh)
      setBase(next)
      reset(initialValues(next))
      setCheck(null)
      setUnconfirmed(false)
      setFoundSaved(true)
      setSheet(false)
    } else {
      setCheck('not-seen')
    }
  }

  const send = (values: EditFormValues) => {
    const repeated = values.added.some((_, i) => additionProblem(base.product, values.added, i, values.reactivated))
    const none = !values.variants.some((v) => !v.remove) && values.reactivated.length + values.added.length === 0
    const problem = repeated
      ? 'Revisá las variantes nuevas: hay combinaciones que ya existen.'
      : base.product.variants.length > 0 && none
        ? variantBlockMessage(0, 0)
        : null
    setBlockedSave(problem)
    if (problem) {
      setSheet(false)
      return
    }
    const payload = buildUpdatePayload(base.product, values)
    setCheck(null)
    setFoundSaved(false)
    setSaved(null)
    update.mutate(payload, {
      onSuccess: (res) => {
        const next = rebase(base, res)
        setSaved(res)
        setBase(next)
        reset(initialValues(next))
        setUnconfirmed(false)
        setSheet(false)
      },
      onError: (err) => {
        if (err instanceof VariantHasStockError) {
          setSheet(false)
          toast.show(variantStockMessage(err.stock), 'info')
          refreshStock(err.variantId, err.stock)
          return
        }
        if (!isUnconfirmed(err)) return
        setUnconfirmed(true)
        void checkSaved(payload.reason)
      },
    })
  }

  // Tras un guardado sin confirmar, el próximo intento pide confirmación: puede quedar duplicado.
  const submit = handleSubmit(
    (values) => {
      if (unconfirmed) {
        setSheet(false)
        setAskRepeat(true)
        return
      }
      send(values)
    },
    (errs) => {
      // Si lo que falla no es el motivo, se cierra la hoja para llegar al campo con error.
      if (Object.keys(errs).some((k) => k !== 'reason')) setSheet(false)
    },
  )
  const confirmRepeat = handleSubmit(send)

  // Falló antes de guardar el producto: no hay nada que comprobar.
  const saveError =
    update.error instanceof NewValueError
      ? `No se guardaron los cambios: falló la carga de un valor nuevo. Intentá de nuevo.`
      : update.error instanceof VariantHasStockError
        ? variantStockMessage(update.error.stock)
        : update.isError && !isUnconfirmed(update.error)
          ? getErrorMessage(update.error)
          : null

  const notice: Notice | null =
    check === 'checking'
      ? { text: 'No pudimos confirmar si se guardó. Comprobando…' }
      : check === 'not-seen'
        ? {
            text: 'Todavía no vemos el cambio. Revisá el producto antes de repetirlo',
            link: { to: `/productos/${id}`, label: 'Ver producto' },
          }
        : check === 'unreachable'
          ? { text: NOT_CONFIRMED_MESSAGE }
          : blockedSave
            ? { text: blockedSave }
            : saveError
              ? { text: saveError, sales: readPendingDeliveries(update.error) }
              : null

  const discard = () => navigate(`/productos/${id}`)
  const saveDisabled = !dirty || update.isPending || check === 'checking'
  const when = saved?.createdAt ? formatDateTime(saved.createdAt) : null

  return (
    <form onSubmit={submit} noValidate className="flex flex-col md:gap-5">
      <EditHeader id={id} name={base.product.name} count={changes.count} />

      <div className="flex flex-col gap-3.5 p-4 pb-32 md:gap-5 md:p-0">
        {foundSaved && (
          <div role="status" className="flex items-center gap-2.5 text-[13.5px] font-semibold text-success-700">
            <SuccessMark size={24} />
            Se guardó
          </div>
        )}
        {saved && !foundSaved && (
          <div role="status" className="flex items-center gap-2.5 text-[13.5px] font-semibold text-success-700">
            <SuccessMark size={24} />
            Guardado{saved.movementRef ? ` · movimiento ${saved.movementRef}` : ''}
            {when ? ` · ${when}` : ''}
          </div>
        )}

        <Reveal
          index={2}
          className="grid grid-cols-1 gap-3.5 md:grid-cols-3 md:gap-[18px] md:rounded-card md:border md:border-border md:bg-surface md:p-6 md:shadow-sh-1"
        >
          <Field label="Nombre" required error={errors.name?.message}>
            {(p) => (
              <input
                {...p}
                {...register('name')}
                autoComplete="off"
                className={inputClass(Boolean(errors.name), changes.name && !errors.name ? 'border-primary-300 bg-primary-50/50' : '')}
              />
            )}
          </Field>
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <CategoryField
                categories={categories}
                value={field.value}
                onChange={(id) => setValue('categoryId', id, { shouldDirty: true, shouldValidate: submitCount > 0 })}
                selectRef={field.ref}
                error={errors.categoryId?.message}
              />
            )}
          />
        </Reveal>

        <Reveal index={3}>
          <EditVariants
            attributes={base.product.attributes}
            variants={base.product.variants}
            changes={changes.variants}
            control={control}
            register={register}
            errors={flatVariantErrors}
            removed={removed}
            blocked={base.product.variants.map((_, i) => variantBlock(i) !== null)}
            onRemove={removeVariant}
            onUndoRemove={(i) => setValue(`variants.${i}.remove`, false, { shouldDirty: true })}
            extra={
              (base.product.attributes.length > 0 || reactivated.length > 0) && (
                <AddedVariants
                  product={base.product}
                  attributes={attributeCatalog}
                  keys={addedRows.fields.map((f) => f.id)}
                  problems={problems}
                  errors={addedErrors}
                  reactivated={reactivated}
                  control={control}
                  register={register}
                  onAdd={() => addedRows.append({ values: base.product.attributes.map(() => ''), cost: '', price: '' })}
                  onRemove={(i) => addedRows.remove(i)}
                  onReactivate={(i, v) => {
                    addedRows.remove(i)
                    setValue('reactivated', [...reactivated, String(v.id)], { shouldDirty: true })
                  }}
                  onUndoReactivate={(vid) =>
                    setValue('reactivated', reactivated.filter((x) => x !== vid), { shouldDirty: true })
                  }
                />
              )
            }
          />
        </Reveal>

        {desktop && (
          <Reveal
            index={4}
            className={`flex flex-wrap items-end gap-4 rounded-card border bg-surface p-5 shadow-sh-1 ${reasonErr ? 'border-danger-200' : 'border-border'}`}
          >
            <div className="min-w-[280px] flex-[1_1_420px]">
              <ReasonField
                {...register('reason')}
                error={reasonErr}
                shakeKey={submitCount}
                placeholder="Ej.: aumento de proveedor, corrección de conteo"
              />
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={discard} disabled={update.isPending}>
                Descartar
              </Button>
              <Button type="submit" loading={update.isPending} disabled={saveDisabled}>
                Guardar cambios
              </Button>
            </div>
            {notice && <SaveNotice notice={notice} className="basis-full" />}
            {!dirty && <p className="basis-full text-[12.5px] text-text-muted">Hacé un cambio para poder guardar.</p>}
          </Reveal>
        )}
      </div>

      {/* Mobile: footer fijo; Guardar abre la hoja con el motivo */}
      {!desktop && (
        <footer className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-1.5 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3">
          <Button size="lg" onClick={() => setSheet(true)} disabled={saveDisabled} className="w-full">
            Guardar cambios
          </Button>
          {!dirty ? (
            <p className="text-center text-[12.5px] text-text-muted">Hacé un cambio para poder guardar.</p>
          ) : (
            <Button variant="ghost" onClick={discard} className="w-full text-ink-700">
              Descartar
            </Button>
          )}
        </footer>
      )}

      {!desktop && sheet && (
        <ReasonSheet
          summary={summarizeChanges(base.product, changes, watched as Partial<EditFormValues>)}
          error={reasonErr}
          shakeKey={submitCount}
          saving={update.isPending}
          notice={notice}
          reasonProps={register('reason')}
          onSave={() => void submit()}
          onClose={() => setSheet(false)}
        />
      )}

      {askRepeat && (
        <ConfirmDialog
          title="¿Guardar de nuevo?"
          description="Es posible que el cambio anterior ya se haya guardado. Si guardás otra vez, puede quedar duplicado."
          confirmLabel="Guardar igual"
          cancelLabel="Revisar primero"
          confirmVariant="confirm"
          onConfirm={() => {
            setAskRepeat(false)
            void confirmRepeat()
          }}
          onCancel={() => setAskRepeat(false)}
        />
      )}

      {guard.blocked && (
        <ConfirmDialog
          title="¿Salir sin guardar?"
          description="Tenés cambios sin guardar. Si salís ahora, se pierden."
          confirmLabel="Salir"
          cancelLabel="Seguir editando"
          onConfirm={guard.leave}
          onCancel={guard.stay}
        />
      )}
    </form>
  )
}

export function ProductEditPage() {
  const { id } = useParams()
  const product = useProduct(id)
  const cats = useCategories()

  // El formulario toma una foto del producto al abrir: tiene que ser la recién pedida, no la del caché.
  const loading = product.isLoading || !product.isFetchedAfterMount || cats.isLoading
  const failed = product.error ?? cats.error
  // Una vez abierto el formulario, un refresco de fondo que falle no lo cierra ni borra lo escrito.
  const [openedId, setOpenedId] = useState<string>()
  const opened = openedId !== undefined && openedId === id
  if (!opened && !loading && !failed && product.data) setOpenedId(id)

  if (loading) {
    return (
      <div className="p-4 md:p-0">
        <FormSkeleton />
      </div>
    )
  }
  if (failed && !opened) {
    return (
      <div className="p-4 md:p-0">
        <Card>
          <ErrorState
            description={getErrorMessage(failed, 'Revisá tu conexión e intentá de nuevo.')}
            onRetry={() => {
              void product.refetch()
              void cats.refetch()
            }}
          />
        </Card>
      </div>
    )
  }
  if (product.notFound || !product.data) return <ProductNotFound />
  if (!product.data.active) {
    return (
      <div className="p-4 md:p-0">
        <ProductUnavailable backTo={`/productos/${product.data.id}`} backLabel="Ver producto" />
      </div>
    )
  }
  return <EditForm product={product.data} categories={cats.categories} />
}
