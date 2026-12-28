import { Link } from 'react-router'
import { ButtonLink } from '../../components/ui/Button'
import type { InactiveProduct } from '../../lib/apiErrors'

/** "Ver producto" hacia cada producto dado de baja; con varios, por nombre. */
export function InactiveProductLinks({ products, asButtons = false, newTab }: { products: InactiveProduct[]; asButtons?: boolean; newTab?: boolean }) {
  return products.map((p) => {
    const to = `/productos/${p.productId}`
    const label = products.length === 1 ? 'Ver producto' : `Ver ${p.name}`
    return asButtons ? (
      <ButtonLink key={String(p.productId)} to={to} size="lg" className="md:h-10">
        {label}
      </ButtonLink>
    ) : (
      <Link key={String(p.productId)} to={to} target={newTab ? '_blank' : undefined} className="mr-2 font-semibold text-primary-700 hover:underline">
        {label}
      </Link>
    )
  })
}
