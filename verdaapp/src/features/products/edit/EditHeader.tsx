import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'
import { Reveal } from '../../../components/ui/Reveal'
import { changesText } from './changes'

export function EditHeader({ id, name, count }: { id: string; name: string; count: number }) {
  const color = count === 0 ? 'text-text-muted' : 'text-primary-700'
  return (
    <>
      {/* Mobile */}
      <header className="flex h-[60px] items-center gap-1 border-b border-border bg-surface px-1.5 md:hidden">
        <Link
          to={`/productos/${id}`}
          aria-label="Volver"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 transition-[background-color,transform] duration-fast active:scale-90 active:bg-ink-100"
        >
          <ChevronLeft className="h-[22px] w-[22px]" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-bold text-text">Editar producto</h1>
          <p className={`text-[12.5px] font-semibold ${color}`} aria-live="polite">
            {changesText(count)}
          </p>
        </div>
      </header>

      {/* Desktop */}
      <div className="hidden flex-col gap-5 md:flex">
        <Reveal as="nav" index={0} aria-label="Ruta" className="flex gap-1.5 text-body-sm text-text-muted">
          <Link to="/productos" className="font-medium text-primary-700 hover:underline">
            Productos
          </Link>
          <span aria-hidden>/</span>
          <Link to={`/productos/${id}`} className="font-medium text-primary-700 hover:underline">
            {name}
          </Link>
          <span aria-hidden>/</span>
          <span>Editar</span>
        </Reveal>
        <Reveal as="header" index={1} className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-bold tracking-[-0.02em] text-text">Editar producto</h1>
            <p className="mt-1 text-body-sm text-text-muted">
              Los cambios quedan registrados como movimiento de edición, con el motivo.
            </p>
          </div>
          <p className={`flex items-center gap-1.5 text-[13px] font-semibold ${color}`} aria-live="polite">
            <span className="h-2 w-2 rounded-full bg-current" aria-hidden />
            {changesText(count)}
          </p>
        </Reveal>
      </div>
    </>
  )
}
