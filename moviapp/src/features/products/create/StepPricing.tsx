import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import { formatMoney } from '../../../utils/format'
import { useIsDesktop } from '../../../hooks/useMediaQuery'
import { parsePrice, selectedCombos } from '../../../utils/product-form'
import type { Combo, FieldErrors, WizardState } from '../../../utils/product-form'
import type { WizardAction } from './wizardReducer'

const err = (id: string, e?: string) =>
  e ? (
    <p id={id} className="mt-1 text-[12px] text-danger-700">
      {e}
    </p>
  ) : null

function ApplyAll({ dispatch }: { dispatch: (a: WizardAction) => void }) {
  const [cost, setCost] = useState('')
  const [price, setPrice] = useState('')
  const [error, setError] = useState('')

  const apply = () => {
    if (!cost.trim() && !price.trim()) return setError('Escribí un costo o un precio para aplicar.')
    if (cost.trim() && parsePrice(cost) === null) return setError('Costo inválido.')
    if (price.trim() && parsePrice(price) === null) return setError('Precio inválido.')
    setError('')
    const asMoney = (text: string) => {
      const n = parsePrice(text)
      return n !== null && Number.isInteger(n) ? formatMoney(n) : text
    }
    dispatch({ type: 'applyAll', cost: asMoney(cost), price: asMoney(price) })
  }

  const field = (id: string, short: string, long: string, value: string, set: (v: string) => void) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1 md:w-[180px] md:flex-none">
      <label htmlFor={id} className="text-[12.5px] font-semibold text-ink-700 md:text-[13px]">
        <span className="md:hidden">{short}</span>
        <span className="hidden md:inline">{long}</span>
      </label>
      <MoneyInput
        id={id}
        value={value}
        onValueChange={(v) => {
          set(v)
          setError('')
        }}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'all-err' : undefined}
        className={inputClass(Boolean(error), 'tabular-nums md:h-[42px]')}
      />
    </div>
  )

  return (
    <div className="rounded-xl border border-dashed border-ink-300 bg-app p-3 md:p-3.5">
      <div className="flex flex-wrap items-end gap-2 md:gap-3">
        {field('all-cost', 'Costo', 'Costo para todas', cost, setCost)}
        {field('all-price', 'Precio', 'Precio para todas', price, setPrice)}
        <Button variant="secondary" onClick={apply} className="h-12 text-primary-700 md:h-10">
          <span className="md:hidden">A todas</span>
          <span className="hidden md:inline">Aplicar a todas</span>
        </Button>
      </div>
      {error && (
        <p id="all-err" role="alert" className="mt-2 text-[12.5px] text-danger-700">
          {error}
        </p>
      )}
    </div>
  )
}

export function StepPricing({
  state,
  errors,
  dispatch,
}: {
  state: WizardState
  errors: FieldErrors
  dispatch: (a: WizardAction) => void
}) {
  const desktop = useIsDesktop()
  const combos = selectedCombos(state)

  const costInput = (c: Combo, cls: string, id?: string) => (
    <>
      <MoneyInput
        id={id}
        value={state.costs[c.key] ?? ''}
        onValueChange={(v) => dispatch({ type: 'setCost', key: c.key, value: v })}
        aria-label={`Costo ${c.label}`}
        aria-invalid={Boolean(errors[`cost:${c.key}`])}
        aria-describedby={desktop && errors[`cost:${c.key}`] ? `ce-${c.key}` : undefined}
        className={cls}
      />
      {desktop && err(`ce-${c.key}`, errors[`cost:${c.key}`])}
    </>
  )
  const priceInput = (c: Combo, cls: string, id?: string) => (
    <>
      <MoneyInput
        id={id}
        value={state.prices[c.key] ?? ''}
        onValueChange={(v) => dispatch({ type: 'setPrice', key: c.key, value: v })}
        aria-label={`Precio ${c.label}`}
        aria-invalid={Boolean(errors[`price:${c.key}`])}
        aria-describedby={desktop && errors[`price:${c.key}`] ? `pe-${c.key}` : undefined}
        className={cls}
      />
      {desktop && err(`pe-${c.key}`, errors[`price:${c.key}`])}
    </>
  )

  return (
    <div className="step-in flex flex-col gap-3 md:gap-4">
      <div className="hidden md:block">
        <h2 className="text-h2 font-bold text-text">Costo y precio</h2>
        <p className="mt-1 text-body-sm text-text-muted">El producto se crea sin stock. Las unidades se cargan con un ingreso.</p>
      </div>
      <ApplyAll dispatch={dispatch} />

      {desktop ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Variante', 'Precio de costo', 'Precio de venta'].map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`border-b border-border bg-ink-50 px-3.5 py-[11px] text-left text-caption font-semibold uppercase tracking-[0.04em] text-text-muted ${i > 0 ? 'w-[170px]' : ''}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {combos.map((c) => (
                <tr key={c.key} className="border-b border-ink-100 last:border-b-0">
                  <td className="px-3.5 py-2.5 text-body-sm font-semibold">{c.label}</td>
                  <td className="px-3.5 py-2.5 align-top">{costInput(c, inputClass(Boolean(errors[`cost:${c.key}`]), 'tabular-nums md:h-9'))}</td>
                  <td className="px-3.5 py-2.5 align-top">{priceInput(c, inputClass(Boolean(errors[`price:${c.key}`]), 'tabular-nums md:h-9'))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul>
          {combos.map((c) => (
            <li key={c.key} className="border-b border-ink-100 py-2.5">
              <p className="text-sm font-semibold">{c.label}</p>
              <div className="mt-1.5 flex gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor={`mc-${c.key}`} className="mb-1 block text-[12.5px] font-semibold text-ink-700">
                    Precio de costo
                  </label>
                  {costInput(c, inputClass(Boolean(errors[`cost:${c.key}`]), '!h-[38px] !px-2.5 !text-sm tabular-nums'), `mc-${c.key}`)}
                </div>
                <div className="min-w-0 flex-1">
                  <label htmlFor={`mp-${c.key}`} className="mb-1 block text-[12.5px] font-semibold text-ink-700">
                    Precio de venta
                  </label>
                  {priceInput(c, inputClass(Boolean(errors[`price:${c.key}`]), '!h-[38px] !px-2.5 !text-sm tabular-nums'), `mp-${c.key}`)}
                </div>
              </div>
              {(errors[`cost:${c.key}`] || errors[`price:${c.key}`]) && (
                <p role="alert" className="mt-1 text-[12px] text-danger-700">
                  {[errors[`cost:${c.key}`], errors[`price:${c.key}`]].filter(Boolean).join(' ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
