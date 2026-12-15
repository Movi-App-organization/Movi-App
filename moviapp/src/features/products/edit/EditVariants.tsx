import { Controller } from 'react-hook-form'
import type { Control, UseFormRegister } from 'react-hook-form'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import { useIsDesktop } from '../../../hooks/useMediaQuery'
import type { ProductAttribute, ProductVariant } from '../../../types/products'
import type { VariantChange } from './changes'
import type { EditFormValues } from './editSchema'

const chg = 'border-primary-300 bg-primary-50/50'

function EditedMark() {
  return (
    <span className="mod-pop inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700">
      <span className="h-1.5 w-1.5 rounded-full bg-primary-600" aria-hidden />
      Editado
    </span>
  )
}

export function EditVariants({
  attributes,
  variants,
  changes,
  control,
  register,
  errors,
}: {
  attributes: ProductAttribute[]
  variants: ProductVariant[]
  changes: VariantChange[]
  control: Control<EditFormValues>
  register: UseFormRegister<EditFormValues>
  errors: { price?: string; stock?: string }[]
}) {
  const desktop = useIsDesktop()
  const label = (v: ProductVariant) =>
    attributes.length ? attributes.map((a) => v.values[a.name]).join(' · ') : 'Variante única'

  const price = (i: number, v: ProductVariant, cls: string) => (
    <Controller
      control={control}
      name={`variants.${i}.price`}
      render={({ field }) => (
        <MoneyInput
          ref={field.ref}
          name={field.name}
          value={field.value}
          onValueChange={field.onChange}
          onBlur={field.onBlur}
          aria-label={`Precio ${label(v)}`}
          aria-invalid={Boolean(errors[i]?.price)}
          className={`${inputClass(Boolean(errors[i]?.price), `tabular-nums ${cls}`)} ${changes[i]?.priceChanged && !errors[i]?.price ? chg : ''}`}
        />
      )}
    />
  )
  const stock = (i: number, v: ProductVariant, cls: string) => (
    <input
      {...register(`variants.${i}.stock`)}
      inputMode="numeric"
      aria-label={`Cantidad ${label(v)}`}
      aria-invalid={Boolean(errors[i]?.stock)}
      className={`${inputClass(Boolean(errors[i]?.stock), `tabular-nums ${cls}`)} ${changes[i]?.stockChanged && !errors[i]?.stock ? chg : ''}`}
    />
  )

  return (
    <section className="overflow-hidden rounded-card border-border bg-surface md:border md:shadow-sh-1">
      <div className="flex items-center justify-between md:border-b md:border-ink-100 md:px-[18px] md:py-4">
        <h2 className="mt-1.5 text-[15px] font-bold text-text md:mt-0 md:text-base">Variantes</h2>
      </div>

      {variants.length === 0 ? (
        <p className="px-5 py-8 text-center text-body-sm text-text-muted">Este producto todavía no tiene variantes.</p>
      ) : desktop ? (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Variante', 'Código', 'Precio', 'Cantidad', ''].map((h, i) => (
                <th
                  key={i}
                  scope="col"
                  className={`border-b border-border bg-ink-50 px-3.5 py-[11px] text-left text-caption font-semibold uppercase tracking-[0.04em] text-text-muted ${i === 2 ? 'w-[190px]' : i === 3 ? 'w-[150px]' : i === 4 ? 'w-[90px]' : ''}`}
                >
                  {h || <span className="sr-only">Estado</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {variants.map((v, i) => (
              <tr key={v.id} className="border-b border-ink-100 transition-colors duration-fast last:border-b-0 hover:bg-ink-50">
                <td className="px-3.5 py-2.5 text-body-sm font-semibold">{label(v)}</td>
                <td className="px-3.5 py-2.5 font-mono text-[12.5px]">{v.code}</td>
                <td className="px-3.5 py-2.5 align-top">
                  {price(i, v, 'md:h-9')}
                  {errors[i]?.price && <p className="mt-1 text-[12px] text-danger-700">{errors[i].price}</p>}
                </td>
                <td className="px-3.5 py-2.5 align-top">
                  {stock(i, v, 'md:h-9')}
                  {errors[i]?.stock && <p className="mt-1 text-[12px] text-danger-700">{errors[i].stock}</p>}
                </td>
                <td className="px-3.5 py-2.5">{(changes[i]?.priceChanged || changes[i]?.stockChanged) && <EditedMark />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="mt-2.5 flex flex-col gap-2.5">
          {variants.map((v, i) => {
            const edited = changes[i]?.priceChanged || changes[i]?.stockChanged
            return (
              <li
                key={v.id}
                className={`vcard rounded-xl border p-3 ${edited ? 'border-primary-300 bg-primary-50/50' : 'border-border bg-surface'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text">{label(v)}</p>
                    <p className="break-all font-mono text-[11.5px] text-text-muted">{v.code}</p>
                  </div>
                  {edited && <EditedMark />}
                </div>
                <div className="mt-2 flex gap-2">
                  <div className="min-w-0 flex-1">{price(i, v, '!h-10 !text-sm')}</div>
                  <div className="w-[88px]">{stock(i, v, '!h-10 !px-2 text-center !text-sm')}</div>
                </div>
                {(errors[i]?.price || errors[i]?.stock) && (
                  <p role="alert" className="mt-1 text-[12px] text-danger-700">
                    {[errors[i]?.price, errors[i]?.stock].filter(Boolean).join(' ')}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
