import { useMutation, useQueryClient } from '@tanstack/react-query'
import { restoreMovement } from '../services/trash-service'

/** Tiempo que dura la animación de salida de la tarjeta (ver .leave-out en motion.css). */
export const LEAVE_MS = 220

const NOW_KEYS = ['movement', 'movements', 'dashboard', 'recent-sales', 'sale', 'sales', 'products', 'product', 'variants', 'sale-variants']

export function useRestoreMovement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string | number) => restoreMovement(id),
    onSuccess: () => {
      // Historial, stock y dashboard se actualizan enseguida.
      for (const key of NOW_KEYS) void qc.invalidateQueries({ queryKey: [key] })
      // La papelera espera a que termine la animación de salida. El timeout vive acá, no en el
      // componente: si el usuario navega antes (p. ej. con el "Ver" del toast), igual se invalida.
      setTimeout(() => void qc.invalidateQueries({ queryKey: ['voided'] }), LEAVE_MS)
    },
  })
}
