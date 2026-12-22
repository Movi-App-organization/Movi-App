import { Check, X } from 'lucide-react'
import { Link } from 'react-router'
import { Reveal } from '../../../components/ui/Reveal'
import { STEP_LABELS } from '../../../utils/product-form'

export function WizardHeader({ step }: { step: number }) {
  return (
    <>
      {/* Mobile: cerrar · título · paso, y barra de 5 segmentos */}
      <header className="flex flex-col gap-2.5 border-b border-border bg-surface px-1.5 pb-3 pt-2.5 md:hidden">
        <div className="flex items-center gap-1">
          <Link
            to="/productos"
            aria-label="Cerrar"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
          >
            <X className="h-[22px] w-[22px]" aria-hidden />
          </Link>
          <div className="flex-1">
            <h1 className="text-base font-bold text-text">Registrar producto</h1>
            <p className="text-[12.5px] tabular-nums text-text-muted">
              Paso {step} de 5 · {STEP_LABELS[step - 1]}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-5 gap-1 px-2.5" role="img" aria-label={`Paso ${step} de 5`}>
          {STEP_LABELS.map((_, i) => (
            <span
              key={i}
              className={`h-1 rounded-pill transition-colors duration-base ease-out ${
                i + 1 < step ? 'bg-success-700' : i + 1 === step ? 'bg-primary-600' : 'bg-ink-200'
              }`}
            />
          ))}
        </div>
      </header>

      {/* Desktop: migas, título y stepper con círculos y líneas */}
      <div className="hidden flex-col gap-5 md:flex">
        <Reveal as="nav" index={0} aria-label="Ruta" className="flex gap-1.5 text-body-sm text-text-muted">
          <Link to="/productos" className="font-medium text-primary-700 hover:underline">
            Productos
          </Link>
          <span aria-hidden>/</span>
          <span>Registrar producto</span>
        </Reveal>
        <Reveal index={1}>
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Registrar producto</h1>
        </Reveal>
        <Reveal index={2}>
          <ol aria-label="Pasos" className="m-0 flex list-none flex-wrap items-center gap-2.5 p-0">
            {STEP_LABELS.map((label, i) => {
              const n = i + 1
              const done = n < step
              const current = n === step
              return (
                <li key={label} className={`flex items-center gap-2.5 ${n < 5 ? 'flex-1' : ''}`}>
                  <span
                    aria-current={current ? 'step' : undefined}
                    className={`flex h-7 w-7 flex-none items-center justify-center rounded-full border-2 text-[13px] font-bold transition-[background-color,border-color,box-shadow] duration-base ${
                      done
                        ? 'border-success-700 bg-success-700 text-on-confirm'
                        : current
                          ? 'border-primary-600 bg-primary-600 text-on-action shadow-[0_0_0_4px_var(--color-primary-100)]'
                          : 'border-ink-300 bg-surface text-text-muted'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : n}
                    <span className="sr-only">{done ? ' (completo)' : ''}</span>
                  </span>
                  <span
                    className={`whitespace-nowrap text-[13px] font-semibold ${
                      current ? 'text-primary-700' : done ? 'text-text' : 'text-text-muted'
                    }`}
                  >
                    {label}
                  </span>
                  {n < 5 && (
                    <span
                      aria-hidden
                      className={`h-0.5 min-w-6 flex-1 transition-colors duration-base ${done ? 'bg-success-700' : 'bg-ink-200'}`}
                    />
                  )}
                </li>
              )
            })}
          </ol>
        </Reveal>
      </div>
    </>
  )
}
