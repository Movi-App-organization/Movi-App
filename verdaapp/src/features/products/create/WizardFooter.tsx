import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button, ButtonLink } from '../../../components/ui/Button'
import type { CreatedProduct } from '../../../types/product-form'

/** Navegación del asistente: dentro de la tarjeta en desktop, fija abajo en mobile. */
export function WizardFooter({
  step,
  created,
  confirmDisabled,
  saving,
  onCancel,
  onBack,
  onNext,
  onConfirm,
}: {
  step: number
  created: CreatedProduct | undefined
  confirmDisabled: boolean
  saving: boolean
  onCancel: () => void
  onBack: () => void
  onNext: () => void
  onConfirm: () => void
}) {
  const box =
    'fixed inset-x-0 bottom-0 z-30 flex gap-2.5 border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 md:static md:items-center md:justify-between md:px-0 md:pb-0 md:pt-[18px] md:border-ink-100'

  if (created) {
    return (
      <footer className={`${box} md:hidden`}>
        <ButtonLink to={`/productos/${created.id}`} variant="secondary" size="lg" className="flex-1">
          Ver producto
        </ButtonLink>
        <ButtonLink to={`/ingreso?nuevo=${created.id}`} size="lg" className="flex-1">
          Cargar stock
        </ButtonLink>
      </footer>
    )
  }

  return (
    <footer className={box}>
      <Button variant="ghost" onClick={onCancel} disabled={saving} className="text-ink-700 hover:bg-ink-100 max-md:hidden">
        Cancelar
      </Button>
      <div className="flex flex-1 gap-2 md:flex-none">
        {step > 1 && (
          <Button
            variant="secondary"
            size="lg"
            onClick={onBack}
            disabled={saving}
            className="back-btn w-[120px] md:h-10 md:w-auto"
            icon={<ChevronLeft className="back hidden h-4 w-4 md:block" strokeWidth={2.2} aria-hidden />}
          >
            Anterior
          </Button>
        )}
        {step < 5 ? (
          <Button
            size="lg"
            onClick={onNext}
            className="go-btn flex-1 md:h-10 md:flex-none"
          >
            Siguiente
            <ChevronRight className="go hidden h-4 w-4 md:block" strokeWidth={2.2} aria-hidden />
          </Button>
        ) : (
          <Button
            variant="confirm"
            size="lg"
            onClick={onConfirm}
            loading={saving}
            disabled={confirmDisabled}
            className="flex-1 disabled:!bg-ink-200 disabled:!text-text-muted disabled:opacity-100 md:h-10 md:flex-none"
            icon={saving ? undefined : <Check className="hidden h-[18px] w-[18px] md:block" strokeWidth={2.4} aria-hidden />}
          >
            Confirmar producto
          </Button>
        )}
      </div>
    </footer>
  )
}
