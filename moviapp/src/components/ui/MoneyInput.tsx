import { forwardRef } from 'react'
import type { InputHTMLAttributes } from 'react'
import { formatMoney } from '../../utils/format'
import { parsePrice } from '../../utils/product-form'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  onValueChange: (v: string) => void
}

/** Input de precio en pesos enteros ($ es-AR): al salir del campo, un número válido se muestra como "$ 29.900". */
export const MoneyInput = forwardRef<HTMLInputElement, Props>(function MoneyInput(
  { value, onValueChange, onBlur, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="$ 0"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      onBlur={(e) => {
        const n = parsePrice(value)
        if (n !== null && Number.isInteger(n) && value.trim() !== formatMoney(n)) onValueChange(formatMoney(n))
        onBlur?.(e)
      }}
      {...rest}
    />
  )
})
