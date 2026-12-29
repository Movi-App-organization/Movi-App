import { CircleAlert, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../../components/ui/Button'
import type { ImportPreview, ImportResult, ImportSummary } from '../../../types/import'

const SHOWN_ERRORS = 50

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const summaryParts = (s: ImportSummary) => [
  plural(s.products, 'producto', 'productos'),
  plural(s.variants, 'variante', 'variantes'),
  plural(s.units, 'unidad', 'unidades'),
]

const chip = 'rounded-pill bg-primary-50 px-2.5 py-1 text-[13px] font-semibold text-primary-700'

export function PreviewView({
  preview,
  notice,
  confirming,
  onConfirm,
  onPickOther,
}: {
  preview: ImportPreview
  notice?: string
  confirming: boolean
  onConfirm: () => void
  onPickOther: () => void
}) {
  const { summary, errors } = preview
  const parts = summaryParts(summary)
  const hidden = errors.length - SHOWN_ERRORS
  return (
    <>
      <p className="text-body-sm font-semibold text-text tabular-nums">{parts.join(' · ')}</p>

      {(summary.newAttributes.length > 0 || summary.newValues.length > 0) && (
        <div className="flex shrink-0 flex-col gap-1.5">
          <p className="text-[13px] text-text-muted">Se van a crear:</p>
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

      <div className="flex shrink-0 flex-col gap-2 md:flex-row-reverse">
        <Button variant="confirm" size="lg" className="h-auto! min-h-12 py-2 md:min-h-10 md:flex-1" loading={confirming} disabled={errors.length > 0} onClick={onConfirm}>
          {confirming ? 'Importando…' : `Crear ${parts.join(', ')}`}
        </Button>
        <Button variant="secondary" size="lg" className="md:h-10" disabled={confirming} onClick={onPickOther}>
          Elegir otro archivo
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
  const movementId = stockInRef === null ? null : Number(stockInRef.replace(/\D/g, ''))
  return (
    <>
      <div className="flex flex-col gap-1.5 rounded-xl bg-ink-50 p-3.5 text-body-sm">
        <p className="font-bold text-text">
          {summary.products === 1 ? 'Se creó 1 producto' : `Se crearon ${summary.products} productos`}
        </p>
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
