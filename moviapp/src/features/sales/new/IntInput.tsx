import { useState } from 'react'
import { formatMoney } from '../../../utils/format'
import { parseInteger } from './saleMath'

/**
 * Input de enteros. Con `money` muestra "$ 33.820" al salir del campo y los dígitos puros al
 * editar (así el cursor no salta). Solo acepta dígitos: sin decimales ni signos.
 */
export function IntInput({
  value,
  onChange,
  money = false,
  max,
  className = '',
  ...rest
}: {
  value: number
  onChange: (n: number) => void
  money?: boolean
  max?: number
  className?: string
  'aria-label'?: string
  id?: string
  placeholder?: string
}) {
  const [editing, setEditing] = useState(false)
  const raw = value ? String(value) : ''
  const text = money && !editing && value ? formatMoney(value) : raw
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={text}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
      onChange={(e) => {
        const n = parseInteger(e.target.value)
        onChange(max !== undefined ? Math.min(max, n) : n)
      }}
      className={`rounded-[9px] border border-border bg-surface px-2.5 text-right text-sm font-medium tabular-nums text-text transition-[border-color,box-shadow] duration-fast placeholder:text-text-muted hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)] focus:outline-none ${className}`}
    />
  )
}
