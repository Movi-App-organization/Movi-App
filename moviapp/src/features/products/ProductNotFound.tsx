import { PackageSearch } from 'lucide-react'
import { ButtonLink } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'

export function ProductNotFound() {
  return (
    <EmptyState
      icon={PackageSearch}
      title="Producto no encontrado"
      description="El producto no existe o fue eliminado."
      action={
        <ButtonLink to="/productos" variant="secondary" className="mt-2">
          Volver a Productos
        </ButtonLink>
      }
    />
  )
}
