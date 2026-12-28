import { Lock } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { InactiveProductLinks } from '../products/InactiveProductLinks'
import type { VoidBlock } from './detailState'
import { movementLink } from './content/shared'

const refLinks = (refs: VoidBlock['refs']): ReactNode =>
  refs.map((r, i) => (
    <span key={String(r.id)}>
      {i > 0 && (i === refs.length - 1 ? ' y ' : ', ')}
      <Link to={movementLink(r.id)} className="font-mono font-semibold text-primary-700 hover:underline">
        {r.ref}
      </Link>
    </span>
  ))

/** Aviso con candado: por qué no se puede anular. */
export function VoidNotice({ block, locked, className = '' }: { block: VoidBlock | null; locked: boolean; className?: string }) {
  let text: ReactNode = null
  if (block && (block.kind === 'productInUse' || block.kind === 'notLatestEdit')) {
    text = block.message
  } else if (block?.kind === 'productInactive') {
    text = (
      <>
        {block.message} <InactiveProductLinks products={block.products ?? []} />
      </>
    )
  } else if (block?.kind === 'exchange') {
    text = (
      <>
        Es el reemplazo de la devolución {refLinks(block.refs)}. Para anularla, anulá la devolución.
      </>
    )
  } else if (block) {
    const many = block.refs.length > 1
    text = block.refs.length === 0 ? (
      'Tiene devoluciones activas. Para anular la venta, anulá primero las devoluciones.'
    ) : (
      <>
        Tiene {many ? 'las devoluciones' : 'la devolución'} {refLinks(block.refs)}. Para anular la venta, anulá primero {many ? 'las devoluciones' : 'la devolución'}.
      </>
    )
  } else if (locked) {
    text = 'Solo un administrador puede anular movimientos'
  }
  if (!text) return null
  return (
    <div className={`warn flex items-start gap-2 rounded-control bg-ink-100 px-3 py-2 text-[13px] leading-[1.45] text-ink-600 ${className}`}>
      <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p>{text}</p>
    </div>
  )
}
