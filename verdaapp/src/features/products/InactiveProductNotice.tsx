import { Ban, CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import { useReactivateProduct } from '../../hooks/useProductStatus'
import type { ProductDetail } from '../../types/products'
import { ProductStatusDialog } from './ProductStatusDialog'

/** Aviso del detalle de un producto dado de baja, con "Reactivar" para el admin. */
export function InactiveProductNotice({ product, isAdmin }: { product: ProductDetail; isAdmin: boolean }) {
  const toast = useToast()
  const reactivate = useReactivateProduct(String(product.id))
  const [open, setOpen] = useState(false)

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-[13.5px] font-medium text-warning-700"
    >
      <Ban className="h-[18px] w-[18px] flex-none" aria-hidden />
      <div className="flex-1">
        <p>Este producto está dado de baja</p>
        {product.creationVoided && <p className="font-normal">El alta está anulada. Recuperala desde Papelera.</p>}
      </div>
      {isAdmin && !product.creationVoided && (
        <Button variant="secondary" icon={<CircleCheck className="h-[18px] w-[18px]" aria-hidden />} onClick={() => setOpen(true)}>
          Reactivar
        </Button>
      )}

      {open && (
        <ProductStatusDialog
          product={product}
          targetActive
          title={`¿Reactivar ${product.name}?`}
          confirmLabel="Reactivar"
          confirmVariant="primary"
          placeholder="Ej.: se vuelve a vender"
          missingReason="Contanos por qué lo reactivás (mínimo 3 letras)."
          saving={reactivate.isPending}
          run={async (reason) => {
            await reactivate.mutateAsync(reason)
            return true
          }}
          onDone={() => {
            setOpen(false)
            toast.show('Producto reactivado')
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
