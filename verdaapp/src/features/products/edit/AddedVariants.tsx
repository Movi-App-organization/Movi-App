import { Plus } from 'lucide-react'
import { useId } from 'react'
import { Controller } from 'react-hook-form'
import type { Control, UseFormRegister } from 'react-hook-form'
import { Button } from '../../../components/ui/Button'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import type { Attribute } from '../../../services/attributes-service'
import type { ProductDetail, ProductVariant } from '../../../types/products'
import { formatMoney } from '../../../utils/format'
import { normalizeText } from '../../../utils/product-form'
import type { AdditionProblem } from './changes'
import type { EditFormValues } from './editSchema'

export type AddedRowErrors = { values?: (string | undefined)[]; cost?: string; price?: string }

const PROBLEM_TEXT: Record<AdditionProblem['kind'], string> = {
  exists: 'Esa combinación ya existe.',
  repeated: 'Ya estás agregando esa combinación.',
  inactive: 'Esa combinación está dada de baja. Si la reactivás, vuelve con su costo y precio anteriores.',
}

const fieldLabel = 'mb-1 block text-[12.5px] font-semibold text-ink-700'

function ErrorText({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p id={id} className="mt-1 text-[12px] text-danger-700">
      {text}
    </p>
  ) : null
}

export function AddedVariants({
  product,
  attributes,
  keys,
  problems,
  errors,
  reactivated,
  control,
  register,
  onAdd,
  onRemove,
  onReactivate,
  onUndoReactivate,
}: {
  product: ProductDetail
  attributes: Attribute[]
  /** Una clave por variante nueva. */
  keys: string[]
  problems: (AdditionProblem | null)[]
  errors: AddedRowErrors[]
  reactivated: string[]
  control: Control<EditFormValues>
  register: UseFormRegister<EditFormValues>
  onAdd: () => void
  onRemove: (index: number) => void
  onReactivate: (index: number, variant: ProductVariant) => void
  onUndoReactivate: (id: string) => void
}) {
  const uid = useId()
  const label = (v: ProductVariant) => product.attributes.map((a) => v.values[a.name]).join(' · ')
  // Sugerencias: los valores del negocio; si todavía no llegaron, los del producto.
  const options = (name: string, fallback: string[]) =>
    attributes.find((a) => normalizeText(a.name) === normalizeText(name))?.values.map((v) => v.value) ?? fallback

  return (
    <>
      {product.attributes.map((a, i) => (
        <datalist key={a.name} id={`${uid}-list-${i}`}>
          {options(a.name, a.values).map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      ))}

      {reactivated.map((id) => {
        const v = product.inactiveVariants.find((x) => String(x.id) === id)
        if (!v) return null
        return (
          <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-300 bg-primary-50/50 p-3">
            <p className="text-body-sm text-text">
              <strong>{label(v)}</strong> se reactiva al guardar, con{' '}
              {v.cost !== undefined && `costo ${formatMoney(v.cost)} y `}precio {formatMoney(v.price)}
              {v.stock > 0 && ` (stock ${v.stock})`}.
            </p>
            <Button variant="ghost" size="sm" onClick={() => onUndoReactivate(id)}>
              Deshacer
            </Button>
          </div>
        )
      })}

      {keys.map((key, i) => {
        const problem = problems[i]
        return (
          <fieldset key={key} className="rounded-xl border border-primary-300 bg-primary-50/50 p-3">
            <legend className="sr-only">Variante nueva {i + 1}</legend>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-text" aria-hidden>
                Variante nueva
              </p>
              <Button variant="ghost" size="sm" onClick={() => onRemove(i)} aria-label={`Quitar variante nueva ${i + 1}`}>
                Quitar
              </Button>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-2 md:grid-cols-4">
              {product.attributes.map((a, j) => (
                <div key={a.name}>
                  <label htmlFor={`${key}-v${j}`} className={fieldLabel}>
                    {a.name}
                  </label>
                  <input
                    id={`${key}-v${j}`}
                    {...register(`added.${i}.values.${j}`)}
                    list={`${uid}-list-${j}`}
                    autoComplete="off"
                    maxLength={50}
                    placeholder="Elegí o escribí"
                    aria-invalid={Boolean(errors[i]?.values?.[j])}
                    className={inputClass(Boolean(errors[i]?.values?.[j]))}
                  />
                  <ErrorText id={`${key}-v${j}-e`} text={errors[i]?.values?.[j]} />
                </div>
              ))}
              {(['cost', 'price'] as const).map((field) => (
                <div key={field}>
                  <label htmlFor={`${key}-${field}`} className={fieldLabel}>
                    {field === 'cost' ? 'Costo' : 'Precio'}
                  </label>
                  <Controller
                    control={control}
                    name={`added.${i}.${field}`}
                    render={({ field: f }) => (
                      <MoneyInput
                        id={`${key}-${field}`}
                        ref={f.ref}
                        name={f.name}
                        value={f.value}
                        onValueChange={f.onChange}
                        onBlur={f.onBlur}
                        aria-invalid={Boolean(errors[i]?.[field])}
                        className={inputClass(Boolean(errors[i]?.[field]), 'tabular-nums')}
                      />
                    )}
                  />
                  <ErrorText id={`${key}-${field}-e`} text={errors[i]?.[field]} />
                </div>
              ))}
            </div>
            <p className="mt-2 text-[12.5px] text-text-muted">El stock se carga con una compra.</p>
            {problem && (
              <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-[13px] font-medium text-danger-700">
                <span>{PROBLEM_TEXT[problem.kind]}</span>
                {problem.kind === 'inactive' && (
                  <Button variant="secondary" size="sm" onClick={() => onReactivate(i, problem.variant)}>
                    Reactivar
                  </Button>
                )}
              </div>
            )}
          </fieldset>
        )
      })}

      {/* Sin atributos (variante única) la API no deja agregar otra. */}
      {product.attributes.length > 0 && (
        <Button variant="secondary" onClick={onAdd} icon={<Plus className="h-4 w-4" aria-hidden />} className="self-start">
          Agregar variante
        </Button>
      )}
    </>
  )
}
