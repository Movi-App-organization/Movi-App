import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { inputClass } from '../../../components/ui/fieldStyles'
import { MoneyInput } from '../../../components/ui/MoneyInput'
import { formatMoney } from '../../../utils/format'
import { useIsDesktop } from '../../../hooks/useMediaQuery'
import { categoryPrefix, parsePrice, parseQty, previewCode, selectedCombos } from '../../../utils/product-form'
import type { Combo, FieldErrors, WizardState } from '../../../utils/product-form'
import type { WizardAction } from './wizardReducer'

const err = (id: string, e?: string) =>
  e ? (
    <p id={id} className="mt-1 text-[12px] text-danger-700">
      {e}
    </p>
  ) : null

function ApplyAll({ dispatch, withStock }: { dispatch: (a: WizardAction) => void; withStock: boolean }) {
  const [price, setPrice] = useState('')
  const [stock, setStock] = useState('')
  const [error, setError] = useState('')

  const apply = () => {
    if (!withStock && !price.trim()) return setError('Escribí un precio para aplicar.')
    if (!price.trim() && !stock.trim()) return setError('Escribí un precio o una cantidad para aplicar.')
    if (price.trim() && parsePrice(price) === null) return setError('Precio inválido.')
    if (stock.trim() && parseQty(stock) === null) return setError('La cantidad debe ser un entero.')
    setError('')
    const n = parsePrice(price)
    dispatch({ type: 'applyAll', price: n !== null && Number.isInteger(n) ? formatMoney(n) : price, stock: stock.trim() })
  }

  return (
    <div className="rounded-xl border border-dashed border-ink-300 bg-app p-3 md:p-3.5">
      <div className="flex flex-wrap items-end gap-2 md:gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1 md:w-[180px] md:flex-none">
          <label htmlFor="all-price" className="text-[12.5px] font-semibold text-ink-700 md:text-[13px]">
            <span className="md:hidden">Precio</span>
            <span className="hidden md:inline">Precio para todas</span>
          </label>
          <MoneyInput
            id="all-price"
            value={price}
            onValueChange={(v) => {
              setPrice(v)
              setError('')
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'all-err' : undefined}
            className={inputClass(Boolean(error), 'tabular-nums md:h-[42px]')}
          />
        </div>
        {withStock && (
        <div className="flex w-20 flex-col gap-1 md:w-[140px]">
          <label htmlFor="all-stock" className="text-[12.5px] font-semibold text-ink-700 md:text-[13px]">
            <span className="md:hidden">Cant.</span>
            <span className="hidden md:inline">Cantidad</span>
          </label>
          <input
            id="all-stock"
            inputMode="numeric"
            placeholder="0"
            value={stock}
            onChange={(e) => {
              setStock(e.target.value)
              setError('')
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'all-err' : undefined}
            className={inputClass(Boolean(error), 'tabular-nums')}
          />
        </div>
        )}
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
  categoryName,
  errors,
  dispatch,
  withStock,
}: {
  state: WizardState
  categoryName: string
  errors: FieldErrors
  dispatch: (a: WizardAction) => void
  withStock: boolean
}) {
  const desktop = useIsDesktop()
  const combos = selectedCombos(state)
  const prefix = categoryName ? categoryPrefix(categoryName) : ''

  const priceInput = (c: Combo, cls: string) => (
    <>
      <MoneyInput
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
  const stockInput = (c: Combo, cls: string) => (
    <>
      <input
        inputMode="numeric"
        placeholder="0"
        value={state.stocks[c.key] ?? ''}
        onChange={(e) => dispatch({ type: 'setStock', key: c.key, value: e.target.value })}
        aria-label={`Cantidad ${c.label}`}
        aria-invalid={Boolean(errors[`stock:${c.key}`])}
        aria-describedby={desktop && errors[`stock:${c.key}`] ? `se-${c.key}` : undefined}
        className={cls}
      />
      {desktop && err(`se-${c.key}`, errors[`stock:${c.key}`])}
    </>
  )

  return (
    <div className="step-in flex flex-col gap-3 md:gap-4">
      <div className="hidden md:block">
        <h2 className="text-h2 font-bold text-text">Precio y cantidad</h2>
        <p className="mt-1 text-body-sm text-text-muted">
          {withStock
            ? 'La cantidad entra como ingreso inicial de stock.'
            : 'Las unidades se cargan con el ingreso, no al crear el producto.'}
        </p>
      </div>
      <ApplyAll dispatch={dispatch} withStock={withStock} />

      {desktop ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {(withStock ? ['Variante', 'Código', 'Precio', 'Cantidad'] : ['Variante', 'Código', 'Precio']).map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`border-b border-border bg-ink-50 px-3.5 py-[11px] text-left text-caption font-semibold uppercase tracking-[0.04em] text-text-muted ${i === 2 ? 'w-[170px]' : i === 3 ? 'w-[150px]' : ''}`}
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
                  <td className="px-3.5 py-2.5 font-mono text-[12.5px]">{previewCode(prefix, c)}</td>
                  <td className="px-3.5 py-2.5 align-top">{priceInput(c, inputClass(Boolean(errors[`price:${c.key}`]), 'tabular-nums md:h-9'))}</td>
                  {withStock && (
                    <td className="px-3.5 py-2.5 align-top">{stockInput(c, inputClass(Boolean(errors[`stock:${c.key}`]), 'tabular-nums md:h-9'))}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul>
          {combos.map((c) => (
            <li key={c.key} className="border-b border-ink-100 py-2.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{c.label}</p>
                  <p className="break-all font-mono text-[11.5px] text-text-muted">{previewCode(prefix, c)}</p>
                </div>
                <div className="w-[104px]">{priceInput(c, inputClass(Boolean(errors[`price:${c.key}`]), '!h-[38px] !px-2.5 !text-sm tabular-nums'))}</div>
                {withStock && <div className="w-[52px]">{stockInput(c, inputClass(Boolean(errors[`stock:${c.key}`]), '!h-[38px] !px-0 text-center !text-sm tabular-nums'))}</div>}
              </div>
              {(errors[`price:${c.key}`] || (withStock && errors[`stock:${c.key}`])) && (
                <p role="alert" className="mt-1 text-[12px] text-danger-700">
                  {[errors[`price:${c.key}`], withStock ? errors[`stock:${c.key}`] : undefined].filter(Boolean).join(' ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
