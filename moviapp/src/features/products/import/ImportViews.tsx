import { CircleAlert, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../../components/ui/Button'
import type { ImportPreview, ImportResult, ImportSummary, NewCategory } from '../../../types/import'
import { categoryKey } from './importFlow'

const SHOWN_ERRORS = 50

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "Se van a crear 2 categorías, 3 productos, 6 variantes y 24 unidades." Sin categorías, se omiten. */
function summaryText(s: ImportSummary) {
  const categories = s.newCategories.length
  const parts = [
    ...(categories > 0 ? [plural(categories, 'categoría', 'categorías')] : []),
    plural(s.products, 'producto', 'productos'),
    plural(s.variants, 'variante', 'variantes'),
  ]
  return `Se van a crear ${parts.join(', ')} y ${plural(s.units, 'unidad', 'unidades')}.`
}

function CategoryChecks({
  categories,
  unchecked,
  disabled,
  onToggle,
  onToggleAll,
}: {
  categories: NewCategory[]
  unchecked: string[]
  disabled: boolean
  onToggle: (key: string, checked: boolean) => void
  onToggleAll: (checked: boolean) => void
}) {
  const box = 'h-4 w-4 shrink-0 accent-primary-600'
  const label = 'flex min-h-8 cursor-pointer items-center gap-2.5 text-body-sm'
  return (
    <fieldset className="m-0 flex shrink-0 flex-col gap-1 rounded-xl border border-border p-3">
      <legend className="px-1 text-[13px] text-text-muted">Categorías nuevas</legend>
      <label className={`${label} font-semibold text-text`}>
        <input type="checkbox" className={box} checked={unchecked.length === 0} disabled={disabled} onChange={(e) => onToggleAll(e.target.checked)} />
        Crear todas
      </label>
      <div className="flex max-h-[18dvh] flex-col gap-1 overflow-y-auto">
        {categories.map(({ name, products }) => {
          const key = categoryKey(name)
          return (
            <label key={key} className={`${label} text-ink-700`}>
              <input type="checkbox" className={box} checked={!unchecked.includes(key)} disabled={disabled} onChange={(e) => onToggle(key, e.target.checked)} />
              <span className="min-w-0 break-words">
                {name} <span className="text-text-muted">· {plural(products, 'producto', 'productos')}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

const chip = 'rounded-pill bg-primary-50 px-2.5 py-1 text-[13px] font-semibold text-primary-700'

export function PreviewView({
  preview,
  notice,
  confirming,
  categories,
  unchecked,
  recalculating,
  onToggle,
  onToggleAll,
  onConfirm,
  onPickOther,
  onCancel,
}: {
  preview: ImportPreview
  notice?: string
  confirming: boolean
  categories: NewCategory[]
  unchecked: string[]
  recalculating: boolean
  onToggle: (key: string, checked: boolean) => void
  onToggleAll: (checked: boolean) => void
  onConfirm: () => void
  onPickOther: () => void
  onCancel: () => void
}) {
  const { summary, errors } = preview
  const hidden = errors.length - SHOWN_ERRORS
  const confirmLabel = () => {
    if (confirming) return 'Creando…'
    if (recalculating) return 'Recalculando…'
    return summary.products === 0 ? 'No hay productos para crear' : 'Crear'
  }
  return (
    <>
      {categories.length > 0 && (
        <CategoryChecks categories={categories} unchecked={unchecked} disabled={confirming} onToggle={onToggle} onToggleAll={onToggleAll} />
      )}

      {(summary.newAttributes.length > 0 || summary.newValues.length > 0) && (
        <div className="flex shrink-0 flex-col gap-1.5">
          <p className="text-[13px] text-text-muted">Atributos y valores nuevos:</p>
          <ul className="m-0 flex max-h-[18dvh] list-none flex-wrap gap-1.5 overflow-y-auto p-0">
            {summary.newAttributes.map((name) => (
              <li key={name} className={chip}>
                Atributo {name}
              </li>
            ))}
            {summary.newValues.map(({ attribute, value }) => (
              <li key={`${attribute}:${value}`} className={chip}>
                {attribute}: {value}
              </li>
            ))}
          </ul>
        </div>
      )}

      {errors.length > 0 && (
        <div role="alert" className="flex shrink-0 flex-col gap-1.5 rounded-xl bg-danger-50 p-3.5 text-body-sm text-danger-700">
          <p className="font-bold">Corregí el archivo y volvé a elegirlo</p>
          <ul className="m-0 flex max-h-[34dvh] list-none flex-col gap-1 overflow-y-auto p-0">
            {errors.slice(0, SHOWN_ERRORS).map((e, i) => (
              <li key={i} className="break-words">
                <strong>Fila {e.row}</strong> · {e.field}: {e.message}
              </li>
            ))}
          </ul>
          {hidden > 0 && (
            <p>
              y {hidden} más ({errors.length} errores en total)
            </p>
          )}
        </div>
      )}

      {notice && (
        <p role="alert" className="text-body-sm text-danger-700">
          {notice}
        </p>
      )}

      <p className="shrink-0 py-1.5 text-[13px] text-text-muted tabular-nums">{summaryText(summary)}</p>

      <div className="flex shrink-0 flex-col gap-2 md:flex-row-reverse">
        <Button variant="confirm" size="lg" className="h-auto! min-h-12 py-2 md:min-h-10 md:flex-1" loading={confirming || recalculating} disabled={errors.length > 0 || summary.products === 0} onClick={onConfirm}>
          {confirmLabel()}
        </Button>
        <Button variant="secondary" size="lg" className="md:h-10" disabled={confirming} onClick={onPickOther}>
          Elegir otro archivo
        </Button>
        <Button variant="ghost" size="lg" className="md:h-10" disabled={confirming} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </>
  )
}

export function StartView({
  error,
  downloading,
  onTemplate,
  onPick,
}: {
  error?: string
  downloading: boolean
  onTemplate: () => void
  onPick: () => void
}) {
  return (
    <>
      <p className="text-body-sm text-ink-600">
        Completá la plantilla con una fila por variante, guardala como CSV UTF-8 y elegí el archivo. Antes de guardar vas a
        ver un resumen.
      </p>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-50 p-3.5 text-body-sm text-danger-700">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button size="lg" className="md:h-10 md:flex-1" icon={<Upload className="h-4 w-4" aria-hidden />} onClick={onPick}>
          Elegir archivo CSV
        </Button>
        <Button variant="secondary" size="lg" className="md:h-10" loading={downloading} onClick={onTemplate}>
          Descargar plantilla
        </Button>
      </div>
    </>
  )
}

export function DoneView({ result, onClose }: { result: ImportResult; onClose: () => void }) {
  const { summary, stockInRef } = result
  const categories = summary.newCategories.length
  const movementId = stockInRef === null ? null : Number(stockInRef.replace(/\D/g, ''))
  return (
    <>
      <div className="flex flex-col gap-1.5 rounded-xl bg-ink-50 p-3.5 text-body-sm">
        <p className="font-bold text-text">
          {summary.products === 1 ? 'Se creó 1 producto' : `Se crearon ${summary.products} productos`}
        </p>
        {categories > 0 && (
          <p className="text-ink-600">
            {categories === 1 ? 'Se creó 1 categoría' : `Se crearon ${categories} categorías`}. Deshacer la importación no
            borra las categorías.
          </p>
        )}
        <p className="text-ink-600">
          {stockInRef === null ? (
            'Ninguna fila tenía stock, así que no se registró una compra.'
          ) : (
            <>
              El stock entró con la compra <strong>{stockInRef}</strong>.
            </>
          )}
        </p>
        <p className="text-[13px] text-text-muted">
          {stockInRef === null
            ? 'Para deshacer, anulá cada alta desde Movimientos.'
            : 'Para deshacer, primero anulá la compra y después cada alta desde Movimientos.'}
        </p>
      </div>
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button size="lg" className="md:h-10 md:flex-1" onClick={onClose}>
          Listo
        </Button>
        {movementId !== null && (
          <Link
            to={`/movimientos/${movementId}`}
            className="inline-flex h-12 items-center justify-center rounded-control border border-border bg-surface px-4 text-body font-medium text-text hover:bg-ink-50 md:h-10"
          >
            Ver en historial
          </Link>
        )}
      </div>
    </>
  )
}
