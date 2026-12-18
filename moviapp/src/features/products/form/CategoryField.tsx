import { Plus, X } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { inputClass } from '../../../components/ui/fieldStyles'
import { useCreateCategory } from '../../../hooks/useCategories'
import { getErrorMessage } from '../../../lib/errorMessage'
import type { Category } from '../../../types/product-form'
import { normalizeText } from '../../../utils/product-form'

/** Select de categoría + "+" que abre el alta inline (Agregar / Cancelar). */
export function CategoryField({
  categories,
  value,
  onChange,
  error,
  selectRef,
  className = '',
}: {
  categories: Category[]
  value: string
  onChange: (id: string) => void
  error?: string
  selectRef?: (el: HTMLSelectElement | null) => void
  className?: string
}) {
  const create = useCreateCategory()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [addError, setAddError] = useState('')
  const newId = useId()

  const cancel = () => {
    setAdding(false)
    setName('')
    setAddError('')
    create.reset()
  }

  const add = () => {
    const n = name.trim()
    if (!n) {
      setAddError('Escribí el nombre de la categoría.')
      return
    }
    // Si ya existe (sin distinguir mayúsculas ni tildes), se selecciona la existente.
    const existing = categories.find((c) => normalizeText(c.name) === normalizeText(n))
    if (existing) {
      onChange(String(existing.id))
      cancel()
      return
    }
    create.mutate(n, {
      onSuccess: (created) => {
        onChange(String(created.id))
        cancel()
      },
      onError: (err) => setAddError(getErrorMessage(err)),
    })
  }

  return (
    <div className={className}>
      <Field label="Categoría" required error={error}>
        {(p) => (
          <div className="flex gap-2">
            <select
              {...p}
              ref={selectRef}
              value={value}
              onChange={(e) => {
                onChange(e.target.value)
                if (adding) cancel()
              }}
              className={inputClass(Boolean(error), `flex-1 ${value ? '' : 'text-text-muted'}`)}
            >
              <option value="" disabled>
                Elegí una categoría
              </option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setAdding(true)}
              aria-label="Agregar categoría"
              aria-expanded={adding}
              className="addc flex h-12 w-12 flex-none items-center justify-center rounded-xl border border-border bg-surface text-primary-700 md:h-[42px] md:w-[42px] md:rounded-control"
            >
              <Plus className="h-[22px] w-[22px] md:h-5 md:w-5" strokeWidth={2.2} aria-hidden />
            </button>
          </div>
        )}
      </Field>

      {adding && (
        <div className="step-in mt-1 flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor={newId} className="sr-only">
              Nombre de la nueva categoría
            </label>
            <input
              id={newId}
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setAddError('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  add()
                }
              }}
              placeholder="Nombre de la nueva categoría"
              aria-invalid={Boolean(addError)}
              aria-describedby={addError ? `${newId}-err` : undefined}
              className={inputClass(Boolean(addError))}
            />
            <Button onClick={add} loading={create.isPending} className="h-12 flex-none md:h-10">
              Agregar
            </Button>
            <Button variant="ghost" onClick={cancel} className="h-10 flex-none text-ink-700 max-md:hidden">
              Cancelar
            </Button>
            <button
              type="button"
              onClick={cancel}
              aria-label="Cancelar"
              className="flex h-11 w-11 flex-none items-center justify-center rounded-xl text-ink-700 md:hidden"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          {addError && (
            <p id={`${newId}-err`} role="alert" className="text-[13px] text-danger-700 md:text-[12.5px]">
              {addError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
