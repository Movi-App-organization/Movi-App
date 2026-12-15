import { Field } from '../../../components/ui/Field'
import { inputClass } from '../../../components/ui/fieldStyles'
import type { Category } from '../../../types/product-form'
import { categoryPrefix } from '../../../utils/product-form'
import type { FieldErrors } from '../../../utils/product-form'
import { CategoryField } from '../form/CategoryField'

export function StepBasics({
  name,
  categoryId,
  categories,
  errors,
  onName,
  onCategory,
}: {
  name: string
  categoryId: string
  categories: Category[]
  errors: FieldErrors
  onName: (v: string) => void
  onCategory: (id: string) => void
}) {
  const category = categories.find((c) => String(c.id) === categoryId)
  const code = category ? `${categoryPrefix(category.name)}-###` : ''
  return (
    <div className="step-in flex max-w-[520px] flex-col gap-4 md:gap-[18px]">
      <div className="hidden md:block">
        <h2 className="text-h2 font-bold text-text">Datos básicos</h2>
        <p className="mt-1 text-body-sm text-text-muted">Lo que se ve en ventas y búsquedas.</p>
      </div>
      <Field label="Nombre" required error={errors.name}>
        {(p) => (
          <input
            {...p}
            value={name}
            onChange={(e) => onName(e.target.value)}
            placeholder="Ej.: Buzo oversize frisa"
            autoComplete="off"
            className={inputClass(Boolean(errors.name))}
          />
        )}
      </Field>
      <CategoryField categories={categories} value={categoryId} onChange={onCategory} error={errors.category} />
      <Field
        label="Código base"
        hint="El prefijo sale de la categoría. El número lo asigna el servidor al guardar."
      >
        {(p) => (
          <input
            {...p}
            readOnly
            value={code}
            placeholder="Se genera al elegir la categoría"
            className={inputClass(false, 'cursor-default bg-ink-100 font-mono text-ink-700')}
          />
        )}
      </Field>
    </div>
  )
}
