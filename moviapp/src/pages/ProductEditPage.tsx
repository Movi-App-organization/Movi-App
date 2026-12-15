import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { ErrorState } from '../components/ui/ErrorState'
import { Field } from '../components/ui/Field'
import { inputClass } from '../components/ui/fieldStyles'
import { Reveal } from '../components/ui/Reveal'
import { useDialogA11y } from '../hooks/useDialogA11y'
import { EditHeader } from '../features/products/edit/EditHeader'
import { EditVariants } from '../features/products/edit/EditVariants'
import { ReasonField } from '../features/products/edit/ReasonField'
import { diffChanges, initialValues, summarizeChanges } from '../features/products/edit/changes'
import { editSchema } from '../features/products/edit/editSchema'
import type { EditFormValues } from '../features/products/edit/editSchema'
import { CategoryField } from '../features/products/form/CategoryField'
import { FormSkeleton } from '../features/products/form/FormSkeleton'
import { SuccessMark } from '../features/products/form/SuccessMark'
import { ProductNotFound } from '../features/products/ProductNotFound'
import { useCategories } from '../hooks/useCategories'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useProduct } from '../hooks/useProduct'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'
import { useUpdateProduct } from '../hooks/useUpdateProduct'
import { SAVE_ERROR_MESSAGE } from '../lib/errors'
import type { Category, UpdatedProduct } from '../types/product-form'
import type { ProductDetail } from '../types/products'
import { normalizeText, parsePrice, parseQty } from '../utils/product-form'

function ReasonSheet({
  summary,
  error,
  shakeKey,
  saving,
  saveFailed,
  reasonProps,
  onSave,
  onClose,
}: {
  summary: string[]
  error?: string
  shakeKey: number
  saving: boolean
  saveFailed: boolean
  reasonProps: ReturnType<ReturnType<typeof useForm<EditFormValues>>['register']>
  onSave: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogA11y(ref, onClose)
  return (
    <div ref={ref} className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
      <button
        type="button"
        data-scrim
        tabIndex={-1}
        aria-label="Cerrar"
        onClick={onClose}
        className="scrim-in flex-1 bg-ink-900/40"
      />
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby="reason-sheet-title"
        className="sheet-in flex flex-col gap-3.5 rounded-t-[22px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.75rem)] pt-2.5 outline-none"
      >
        <span className="h-[5px] w-10 self-center rounded-pill bg-ink-300" aria-hidden />
        <p id="reason-sheet-title" className="text-h2 font-bold text-text">
          ¿Por qué cambiás el producto?
        </p>
        <ul className="m-0 list-none p-0 text-sm text-ink-600">
          {summary.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <ReasonField {...reasonProps} error={error} shakeKey={shakeKey} placeholder="Ej.: aumento de proveedor" />
        {saveFailed && (
          <p role="alert" className="text-[13px] font-medium text-danger-700">
            {SAVE_ERROR_MESSAGE}
          </p>
        )}
        <Button size="lg" onClick={onSave} loading={saving}>
          Guardar
        </Button>
        <Button variant="secondary" size="lg" onClick={onClose} disabled={saving}>
          Seguir editando
        </Button>
      </div>
    </div>
  )
}

function EditForm({ product, categories }: { product: ProductDetail; categories: Category[] }) {
  const navigate = useNavigate()
  const desktop = useIsDesktop()
  const update = useUpdateProduct(String(product.id))
  const [sheet, setSheet] = useState(false)
  const [saved, setSaved] = useState<UpdatedProduct | null>(null)

  // La categoría llega por id si la API lo manda; si no, se busca por nombre.
  const categoryId = useMemo(() => {
    if (product.categoryId !== undefined) return String(product.categoryId)
    const hit = categories.find((c) => normalizeText(c.name) === normalizeText(product.category))
    return hit ? String(hit.id) : ''
  }, [product, categories])

  const defaults = useMemo(() => initialValues(product, categoryId), [product, categoryId])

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

  // Si el producto se refresca (después de guardar), el formulario parte de los datos nuevos.
  useEffect(() => reset(defaults), [defaults, reset])

  const watched = useWatch({ control })
  const changes = useMemo(
    () => diffChanges(product, categoryId, watched as Partial<EditFormValues>),
    [product, categoryId, watched],
  )
  const dirty = changes.count > 0
  const guard = useUnsavedGuard(dirty && !saved)

  const reasonErr = errors.reason?.message
  const variantErrors = (errors.variants ?? []) as { price?: { message?: string }; stock?: { message?: string } }[]
  const flatVariantErrors = product.variants.map((_, i) => ({
    price: variantErrors[i]?.price?.message,
    stock: variantErrors[i]?.stock?.message,
  }))

  const submit = handleSubmit(
    (values) => {
      const payload = {
        name: values.name.trim(),
        categoryId: values.categoryId,
        baseCode: values.baseCode.trim(),
        reason: values.reason.trim(),
        variants: product.variants.flatMap((v, i) =>
          changes.variants[i].priceChanged || changes.variants[i].stockChanged
            ? [
                {
                  id: v.id,
                  price: parsePrice(values.variants[i].price) ?? v.price,
                  stock: parseQty(values.variants[i].stock) ?? v.stock,
                },
              ]
            : [],
        ),
      }
      update.mutate(payload, {
        onSuccess: (res) => {
          setSaved(res)
          setSheet(false)
        },
      })
    },
    (errs) => {
      // Si lo que falla no es el motivo, se cierra la hoja para llegar al campo con error.
      if (Object.keys(errs).some((k) => k !== 'reason')) setSheet(false)
    },
  )

  const discard = () => navigate(`/productos/${product.id}`)
  const saveDisabled = !dirty || update.isPending
  const when = saved?.createdAt ? new Date(saved.createdAt).toLocaleString('es-AR') : null

  return (
    <form onSubmit={submit} noValidate className="flex flex-col md:gap-5">
      <EditHeader id={String(product.id)} name={product.name} count={changes.count} />

      <div className="flex flex-col gap-3.5 p-4 pb-32 md:gap-5 md:p-0">
        {saved && (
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
          {desktop && (
            <Field label="Código base" required error={errors.baseCode?.message}>
              {(p) => (
                <input
                  {...p}
                  {...register('baseCode')}
                  autoComplete="off"
                  className={inputClass(
                    Boolean(errors.baseCode),
                    `font-mono ${changes.baseCode && !errors.baseCode ? 'border-primary-300 bg-primary-50/50' : ''}`,
                  )}
                />
              )}
            </Field>
          )}
        </Reveal>

        <Reveal index={3}>
          <EditVariants
            attributes={product.attributes}
            variants={product.variants}
            changes={changes.variants}
            control={control}
            register={register}
            errors={flatVariantErrors}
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
            {update.isError && (
              <p role="alert" className="basis-full text-[13px] font-medium text-danger-700">
                {SAVE_ERROR_MESSAGE}
              </p>
            )}
            {!dirty && <p className="basis-full text-[12.5px] text-text-muted">Hacé un cambio para poder guardar.</p>}
          </Reveal>
        )}
      </div>

      {/* Mobile: footer fijo; Guardar abre la hoja con el motivo */}
      {!desktop && (
        <footer className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-1.5 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3">
          <Button size="lg" onClick={() => setSheet(true)} disabled={!dirty || update.isPending} className="w-full">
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
          summary={summarizeChanges(product, changes, watched as Partial<EditFormValues>)}
          error={reasonErr}
          shakeKey={submitCount}
          saving={update.isPending}
          saveFailed={update.isError}
          reasonProps={register('reason')}
          onSave={() => void submit()}
          onClose={() => setSheet(false)}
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

  const loading = product.isLoading || cats.isLoading
  if (loading) {
    return (
      <div className="p-4 md:p-0">
        <FormSkeleton />
      </div>
    )
  }
  if (product.error || cats.error) {
    return (
      <div className="p-4 md:p-0">
        <Card>
          <ErrorState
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
  return <EditForm product={product.data} categories={cats.categories} />
}
