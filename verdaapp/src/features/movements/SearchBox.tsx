import { Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'

const DEBOUNCE_MS = 300

/** Buscador con debounce. El texto se edita en local y se emite a la URL; si la URL cambia por otro motivo, lo sigue. */
export function SearchBox({
  value,
  onChange,
  className = '',
  placeholder = 'Número, cliente o producto',
  label = 'Buscar movimiento',
  id = 'mov-q',
}: {
  value: string
  onChange: (q: string) => void
  className?: string
  placeholder?: string
  label?: string
  id?: string
}) {
  const [text, setText] = useState(value)
  const [emitted, setEmitted] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    if (value !== emitted) {
      setText(value)
      setEmitted(value)
    }
  }

  useEffect(() => {
    if (text === emitted) return
    const t = setTimeout(() => {
      setEmitted(text)
      onChange(text)
    }, DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [text, emitted, onChange])

  const clear = () => {
    setText('')
    setEmitted('')
    onChange('')
  }

  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-[13px] h-5 w-5 text-text-muted md:top-[11px]" aria-hidden />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className="h-[46px] w-full rounded-xl border border-border bg-surface pl-[42px] pr-10 text-base text-text transition-[border-color,box-shadow] duration-fast placeholder:text-text-muted hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)] focus:outline-none md:h-[46px] md:text-body-sm"
      />
      {text !== '' && (
        <button
          type="button"
          aria-label="Limpiar búsqueda"
          onClick={clear}
          className="absolute right-1.5 top-1.5 flex h-[34px] w-[34px] items-center justify-center rounded-lg text-text-muted transition-[background-color,transform] duration-fast hover:bg-danger-50 active:scale-90"
        >
          <X className="h-[18px] w-[18px]" aria-hidden />
        </button>
      )}
    </div>
  )
}
