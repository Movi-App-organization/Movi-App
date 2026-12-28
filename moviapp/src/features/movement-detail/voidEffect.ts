import type { MovementDetail } from '../../types/movement-detail'
import { formatMoney } from '../../utils/format'

const units = (n: number) => (n === 1 ? '1 unidad' : `${n} unidades`)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? ''))

/** Texto informativo del efecto de anular. El efecto real lo hace la API. */
export function voidEffectText(d: MovementDetail): string {
  switch (d.type) {
    case 'sale': {
      const paid = sum(d.payments.map((p) => p.amount))
      // Lo encargado y sin entregar nunca salió del stock: no vuelve.
      const waiting = sum(d.lines.filter((l) => l.isBackorder && !l.isDelivered).map((l) => l.quantity))
      const back = d.unitsAffected === 0 ? 'No vuelve nada al stock' : `${d.unitsAffected === 1 ? 'Vuelve' : 'Vuelven'} ${units(d.unitsAffected)} al stock`
      const note = waiting === 0 ? '' : ` Lo encargado sin entregar (${units(waiting)}) no vuelve, porque todavía no había salido.`
      const pay =
        paid === 0 ? '' : d.payments.length === 1 ? ` y se anula el cobro de ${formatMoney(paid)}` : ` y se anulan sus cobros (${formatMoney(paid)})`
      return `${back}${pay}.${note} La venta pasa a la Papelera y se puede recuperar.`
    }
    case 'return': {
      const parts = d.returned.filter((l) => l.condition === 'good').map((l) => `${l.name} sale del stock`)
      if (d.replacement) {
        parts.push(...d.replacement.lines.map((l) => `${l.name} vuelve`))
        parts.push(`se anula la venta de reemplazo ${d.replacement.sale.ref}`)
      } else {
        parts.push('se anula el reintegro')
      }
      return `Se revierte todo: ${list(parts)}.`
    }
    case 'stock_in': {
      const n = sum(d.lines.map((l) => l.quantity))
      const stock = n === 1 ? 'Se descuenta 1 unidad del stock.' : `Se descuentan las ${n} unidades del stock.`
      const paid = d.purchase?.paid ?? 0
      const pay = paid > 0 ? ` También se anulan sus pagos (${formatMoney(paid)}).` : ''
      return `${stock} El costo y el precio quedan en los del último movimiento activo.${pay}`
    }
    case 'stock_out': {
      const n = sum(d.lines.map((l) => l.quantity))
      return n === 1 ? 'Vuelve 1 unidad al stock.' : `Vuelven ${n} unidades al stock.`
    }
    case 'product_edit':
      return `El producto vuelve a los valores anteriores: ${d.changes.map((c) => `${c.field} ${c.before}`).join(' · ')}.`
    case 'product_create':
      return d.variants.length === 1
        ? 'El producto y su variante dejan de estar disponibles para vender.'
        : `El producto y sus ${d.variants.length} variantes dejan de estar disponibles para vender.`
  }
}

const VOID_LABEL: Record<MovementDetail['type'], { action: string; done: string }> = {
  sale: { action: 'Anular venta', done: 'Venta anulada' },
  return: { action: 'Anular devolución', done: 'Devolución anulada' },
  stock_in: { action: 'Anular compra', done: 'Compra anulada' },
  stock_out: { action: 'Anular egreso', done: 'Egreso anulado' },
  product_edit: { action: 'Anular edición', done: 'Edición anulada' },
  product_create: { action: 'Anular alta', done: 'Alta anulada' },
}

export function voidLabels(type: MovementDetail['type'], productActive?: boolean) {
  if (type === 'product_edit' && productActive === false) return { action: 'Anular baja', done: 'Baja anulada' }
  if (type === 'product_edit' && productActive === true) return { action: 'Anular reactivación', done: 'Reactivación anulada' }
  return VOID_LABEL[type]
}
