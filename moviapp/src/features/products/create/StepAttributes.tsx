import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { inputClass } from '../../../components/ui/fieldStyles'
import { newId, normalizeText } from '../../../utils/product-form'
import type { FieldErrors, WizardAttribute } from '../../../utils/product-form'
import type { WizardAction } from './wizardReducer'

function ValueChip({
  label,
  onRename,
  onRemove,
}: {
  label: string
  onRename: (next: string) => void
  onRemove: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(label)

  const commit = () => {
    const next = draft.trim()
    setEditing(false)
    if (next !== label) onRename(next) // si no es válido, la tarjeta muestra el aviso y el valor no cambia
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        aria-label={`Renombrar ${label}`}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
          if (e.key === 'Escape') {
            e.stopPropagation()
            setDraft(label)
            setEditing(false)
          }
        }}
        className={inputClass(false, 'h-9 w-32 md:h-8 md:w-32')}
      />
    )
  }

  return (
    <span className="vchip inline-flex h-9 items-center gap-1 rounded-[10px] bg-primary-50 pl-3.5 pr-1.5 text-sm font-semibold text-primary-700 md:h-8 md:rounded-sm md:pl-3 md:text-[13px]">
      <button
        type="button"
        onClick={() => {
          setDraft(label)
          setEditing(true)
        }}
        aria-label={`Renombrar ${label}`}
        className="group inline-flex items-center gap-1.5 rounded-sm"
      >
        {label}
        <Pencil className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-70 group-focus-visible:opacity-70" aria-hidden />
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Quitar ${label}`}
        className="flex h-[26px] w-[26px] items-center justify-center rounded-sm text-primary-700 transition-colors hover:bg-primary-100 md:h-[22px] md:w-[22px]"
      >
        <X className="h-3 w-3" strokeWidth={2.5} aria-hidden />
      </button>
    </span>
  )
}

function AttributeCard({
  attr,
  errors,
  dispatch,
}: {
  attr: WizardAttribute
  errors: FieldErrors
  dispatch: (a: WizardAction) => void
}) {
  const uid = useId()
  const [draft, setDraft] = useState('')
  const [valueError, setValueError] = useState('')
  const nameErr = errors[`attr-name:${attr.id}`]
  const valuesErr = errors[`attr-values:${attr.id}`]
  const shownErr = valueError || valuesErr

  const exists = (label: string, exceptId?: string) =>
    attr.values.some((v) => v.id !== exceptId && normalizeText(v.label) === normalizeText(label))

  const add = () => {
    const label = draft.trim()
    if (!label) return setValueError('Escribí un valor.')
    if (exists(label)) return setValueError('Ese valor ya está en la lista.')
    dispatch({ type: 'addValue', attrId: attr.id, id: newId(), label })
    setDraft('')
    setValueError('')
  }

  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-border p-3.5 md:rounded-xl md:p-4">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <input
            value={attr.name}
            onChange={(e) => dispatch({ type: 'renameAttribute', id: attr.id, name: e.target.value })}
            aria-label="Nombre del atributo"
            aria-invalid={Boolean(nameErr)}
            aria-describedby={nameErr ? `${uid}-name-err` : undefined}
            placeholder="Ej.: Talle"
            autoComplete="off"
            className={inputClass(Boolean(nameErr), 'font-semibold md:w-[200px]')}
          />
        </div>
        <span className="text-[13px] tabular-nums text-text-muted">
          {attr.values.length} {attr.values.length === 1 ? 'valor' : 'valores'}
        </span>
        <button
          type="button"
          onClick={() => dispatch({ type: 'removeAttribute', id: attr.id })}
          aria-label={`Quitar atributo ${attr.name || 'sin nombre'}`}
          className="ml-auto flex h-10 w-10 items-center justify-center rounded-control text-text-muted transition-colors hover:bg-danger-50 hover:text-danger-700"
        >
          <Trash2 className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </div>
      {nameErr && (
        <p id={`${uid}-name-err`} className="-mt-1.5 text-[13px] text-danger-700 md:text-[12.5px]">
          {nameErr}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {attr.values.map((v) => (
          <ValueChip
            key={v.id}
            label={v.label}
            onRemove={() => dispatch({ type: 'removeValue', attrId: attr.id, id: v.id })}
            onRename={(next) => {
              if (!next) return setValueError('Escribí un valor.')
              if (exists(next, v.id)) return setValueError('Ese valor ya está en la lista.')
              setValueError('')
              dispatch({ type: 'renameValue', attrId: attr.id, id: v.id, label: next })
            }}
          />
        ))}
        <div className="flex items-center gap-1.5">
          <input
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              setValueError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
            aria-label={`Nuevo valor de ${attr.name || 'atributo'}`}
            aria-invalid={Boolean(shownErr)}
            aria-describedby={shownErr ? `${uid}-val-err` : undefined}
            placeholder="Agregá un valor y Enter"
            autoComplete="off"
            className={inputClass(Boolean(shownErr), 'h-9 w-[200px] md:h-8 md:w-[220px]')}
          />
          <button
            type="button"
            onClick={add}
            aria-label="Agregar valor"
            className="addc flex h-9 w-9 items-center justify-center rounded-control border border-border bg-surface text-primary-700 md:h-8 md:w-8"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden />
          </button>
        </div>
      </div>
      {shownErr && (
        <p id={`${uid}-val-err`} role="alert" className="-mt-1.5 text-[13px] text-danger-700 md:text-[12.5px]">
          {shownErr}
        </p>
      )}
    </div>
  )
}

export function StepAttributes({
  attributes,
  errors,
  dispatch,
}: {
  attributes: WizardAttribute[]
  errors: FieldErrors
  dispatch: (a: WizardAction) => void
}) {
  return (
    <div className="step-in flex flex-col gap-3.5 md:gap-[18px]">
      <div className="hidden md:block">
        <h2 className="text-h2 font-bold text-text">Atributos y valores</h2>
        <p className="mt-1 text-body-sm text-text-muted">
          Cada combinación de valores es una variante con su propio código y stock.
        </p>
      </div>
      {attributes.map((a) => (
        <AttributeCard key={a.id} attr={a} errors={errors} dispatch={dispatch} />
      ))}
      {attributes.length === 0 && (
        <div className="flex flex-col items-center gap-1.5 rounded-[14px] border border-dashed border-ink-300 px-[18px] py-6 text-center md:rounded-xl md:px-5 md:py-7">
          <p className="text-[14.5px] font-bold text-text">Sin atributos</p>
          <p className="max-w-[380px] text-[13px] leading-[1.45] text-text-muted md:text-[13.5px]">
            Si el producto no tiene talles, colores u otras opciones, seguí así: se crea con una sola variante.
          </p>
        </div>
      )}
      <Button
        variant="secondary"
        onClick={() => dispatch({ type: 'addAttribute', id: newId() })}
        className="addc h-12 w-full border-dashed text-primary-700 md:h-10 md:w-auto md:self-start md:border-solid"
        icon={<Plus className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />}
      >
        <span className="md:hidden">Agregar atributo</span>
        <span className="hidden md:inline">Agregar atributo (talle, color, modelo…)</span>
      </Button>
    </div>
  )
}
