import { forwardRef, useEffect, useRef } from 'react'
import type { InputHTMLAttributes } from 'react'
import { Field } from '../../../components/ui/Field'
import { inputClass } from '../../../components/ui/fieldStyles'

/** Campo "Motivo del cambio": rojo + sacudida cuando falta (cada intento fallido vuelve a sacudir). */
export const ReasonField = forwardRef<
  HTMLInputElement,
  { error?: string; shakeKey: number; placeholder: string } & InputHTMLAttributes<HTMLInputElement>
>(function ReasonField({ error, shakeKey, placeholder, ...input }, ref) {
  const box = useRef<HTMLDivElement>(null)

  // Reinicia la animación sin remontar el input (así no se pierde el foco al escribir).
  useEffect(() => {
    const el = box.current
    if (!el || !error) return
    el.classList.remove('shake')
    void el.offsetWidth
    el.classList.add('shake')
  }, [error, shakeKey])

  return (
    <div ref={box}>
      <Field label="Motivo del cambio" required error={error}>
        {(p) => (
          <input
            {...p}
            {...input}
            ref={ref}
            placeholder={placeholder}
            autoComplete="off"
            className={inputClass(Boolean(error))}
          />
        )}
      </Field>
    </div>
  )
})
