import { Ban } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import { useDeactivateProduct } from '../../hooks/useProductStatus'
import type { ProductDetail } from '../../types/products'
import { DEACTIVATE_PRODUCT_TEXT, deactivationStock, productBlockMessage } from './deactivation'
import { ProductStatusDialog } from './ProductStatusDialog'

export function DeactivateProduct({ product, className = '' }: { product: ProductDetail; className?: string }) {
  const toast = useToast()
  const navigate = useNavigate()
  const deactivate = useDeactivateProduct(String(product.id))
  const [open, setOpen] = useState(false)
  const { total, hidden } = deactivationStock(product)
  const blocked = productBlockMessage(total, hidden)

  return (
    <>
      {/* aria-disabled y no disabled: tiene que responder para explicar por qué no se puede. */}
      <Button
        variant="secondary"
        aria-disabled={blocked ? true : undefined}
        icon={<Ban className="h-[18px] w-[18px] text-danger-700" aria-hidden />}
        className={`aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${className}`}
        onClick={() => {
          if (blocked) return toast.show(blocked, 'info')
          setOpen(true)
        }}
      >
        Dar de baja
      </Button>

      {open && (
        <ProductStatusDialog
          product={product}
          targetActive={false}
          title={`¿Dar de baja ${product.name}?`}
          description={DEACTIVATE_PRODUCT_TEXT}
          confirmLabel="Dar de baja"
          confirmVariant="danger"
          placeholder="Ej.: no se vende más"
          missingReason="Contanos por qué lo das de baja (mínimo 3 letras)."
          saving={deactivate.isPending}
          run={async (reason) => {
            const res = await deactivate.mutateAsync(reason)
            if (res.status === 'done') return true
            setOpen(false)
            toast.show(productBlockMessage(res.stock, res.hidden) ?? '', 'info')
            return false
          }}
          onDone={() => {
            toast.show('Producto dado de baja')
            navigate('/productos', { replace: true })
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
