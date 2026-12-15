import { buildCombos, previewCode, categoryPrefix } from '../../../utils/product-form'
import type { FieldErrors, WizardState } from '../../../utils/product-form'
import type { WizardAction } from './wizardReducer'

export function StepVariants({
  state,
  categoryName,
  errors,
  dispatch,
}: {
  state: WizardState
  categoryName: string
  errors: FieldErrors
  dispatch: (a: WizardAction) => void
}) {
  const combos = buildCombos(state.attributes)
  const prefix = categoryName ? categoryPrefix(categoryName) : ''
  const usable = state.attributes.filter((a) => a.values.length > 0)
  const hint =
    usable.length === 0
      ? 'Sin atributos, el producto tiene una sola variante con el código base.'
      : `${usable.map((a) => `${a.name.trim()} (${a.values.length})`).join(' × ')} = ${combos.length} ${
          combos.length === 1 ? 'variante' : 'variantes'
        }. Desmarcá las que no vas a tener.`

  return (
    <div className="step-in flex flex-col gap-3 md:gap-4">
      <div>
        <h2 className="hidden text-h2 font-bold text-text md:block">Variantes generadas</h2>
        <p className="text-sm text-ink-600 md:mt-1 md:text-body-sm md:text-text-muted">{hint}</p>
      </div>
      <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {combos.map((c) => {
          const checked = !state.excluded[c.key]
          return (
            <li key={c.key}>
              <label
                className={`vcard flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 ${
                  checked ? 'border-primary-200 bg-[color-mix(in_srgb,var(--color-primary-50)_55%,white)]' : 'border-border bg-surface'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => dispatch({ type: 'toggleCombo', key: c.key })}
                  aria-invalid={Boolean(errors.variants)}
                  className="mt-0.5 h-5 w-5 accent-primary-600 md:h-[18px] md:w-[18px]"
                />
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-text md:text-sm">{c.label}</span>
                  <span className="mt-1 block break-all font-mono text-[11.5px] text-ink-600 md:text-[12.5px]">
                    {previewCode(prefix, c)}
                  </span>
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      {errors.variants && (
        <p role="alert" className="text-[13px] font-medium text-danger-700">
          {errors.variants}
        </p>
      )}
    </div>
  )
}
