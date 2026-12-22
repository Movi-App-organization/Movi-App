import { AlertTriangle } from 'lucide-react'
import { Link } from 'react-router'
import { ButtonLink } from '../../../components/ui/Button'
import type { CreatedProduct } from '../../../types/product-form'
import { SuccessMark } from '../form/SuccessMark'
import { formatDateTime } from '../../../utils/format'

export type WizardSummary = {
  name: string
  category: string
  attributes: string
  variants: string
  units: string
}

function Item({ label, children, mobileOnly = false }: { label: string; children: string; mobileOnly?: boolean }) {
  return (
    <div className={`${mobileOnly ? 'md:hidden ' : ''}flex items-center justify-between gap-3 md:block md:rounded-xl md:border md:border-border md:p-3.5`}>
      <dt className="text-sm text-text-muted md:text-xs">{label}</dt>
      <dd className="m-0 text-right text-sm font-bold tabular-nums md:mt-1 md:text-left md:text-body">{children}</dd>
    </div>
  )
}

/** Aviso de un guardado fallido o sin confirmar. `link` apunta a un producto que puede ser el recién creado. */
export type CreateNotice = { text: string; link?: { to: string; label: string } }

export function StepReview({
  summary,
  missing,
  notice,
  created,
  withStock,
}: {
  summary: WizardSummary
  missing: boolean
  notice: CreateNotice | null
  created: CreatedProduct | undefined
  withStock: boolean
}) {
  const when = created?.createdAt ? formatDateTime(created.createdAt) : null
  return (
    <div className="step-in flex flex-col gap-3 md:gap-4">
      <div className="hidden md:block">
        <h2 className="text-h2 font-bold text-text">Revisá y confirmá</h2>
        <p className="mt-1 text-body-sm text-text-muted">
          {withStock
            ? 'Se crea el producto y un ingreso inicial con estas cantidades.'
            : 'Se crea el producto sin stock. Las unidades se registran con el ingreso.'}
        </p>
      </div>

      <dl className="m-0 flex flex-col gap-2 rounded-[14px] border border-border p-3.5 md:grid md:grid-cols-3 md:gap-3 md:border-0 md:p-0">
        <Item label="Producto">{summary.name}</Item>
        <Item label="Categoría" mobileOnly>{summary.category}</Item>
        <Item label="Variantes">{summary.variants}</Item>
        {withStock && <Item label="Unidades iniciales">{summary.units}</Item>}
      </dl>

      {missing && !created && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-[13.5px] font-medium leading-snug text-warning-700"
        >
          <AlertTriangle className="hidden h-[18px] w-[18px] flex-none md:block" aria-hidden />
          {withStock ? 'Faltan datos: completá nombre, categoría, precio y cantidad para confirmar.' : 'Faltan datos: completá nombre, categoría y precio para confirmar.'}
        </div>
      )}

      {notice && !created && (
        <div
          role="alert"
          className="rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-3 text-[13.5px] font-medium text-danger-700"
        >
          {notice.text}
          {notice.link && (
            <>
              {' '}
              <Link to={notice.link.to} className="font-semibold underline">
                {notice.link.label}
              </Link>
            </>
          )}
        </div>
      )}

      {created && (
        <div role="status" className="flex items-center gap-3.5 rounded-xl border border-success-200 bg-success-50 p-3.5 md:p-4">
          <SuccessMark size={40} />
          <div className="min-w-0">
            <p className="font-bold text-success-800">Producto registrado</p>
            {(created.movementRef || when) && (
              <p className="text-[12.5px] tabular-nums text-success-700 md:text-[13px]">
                {[created.movementRef && `Movimiento ${created.movementRef}`, when]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
          <ButtonLink to={`/productos/${created.id}`} variant="secondary" className="ml-auto max-md:hidden">
            Ver producto
          </ButtonLink>
        </div>
      )}
    </div>
  )
}
