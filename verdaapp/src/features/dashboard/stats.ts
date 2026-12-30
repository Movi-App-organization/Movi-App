import type { Dashboard } from '../../types/dashboard'
import { formatMoney } from '../../utils/format'
import type { dashboardLinks } from './links'
import type { Stat } from './StatSection'

type Links = ReturnType<typeof dashboardLinks>

export function salesStats({ period, current }: Dashboard, links: Links, isAdmin: boolean): Stat[] {
  const pending: Stat = { label: 'Ventas pendientes', value: String(current.pendingCount), note: 'A hoy · sin finalizar', to: links.pending }
  if (!isAdmin) return [{ highlight: true, label: 'Ventas de hoy', value: String(period.salesTotal), to: links.sales }, pending]
  return [
    { highlight: true, label: 'Ventas totales', value: String(period.salesTotal), note: 'Incluye las ventas pendientes', to: links.sales },
    pending,
    { label: 'Ingresos cobrados', value: formatMoney(period.collected!), to: links.collected },
  ]
}

/** El desglose solo se puede sacar de `items` cuando vienen todas las variantes en falta. */
function shortageNote({ total, items }: NonNullable<Dashboard['current']['stockShortage']>): string | undefined {
  if (total === 0 || total > items.length) return undefined
  const out = items.filter((v) => v.stock <= 0).length
  return `${out} sin stock · ${total - out} bajo el umbral`
}

/** Solo admin: la API le manda todos estos campos. */
export function stockStats({ period, current }: Dashboard, links: Links): Stat[] {
  return [
    { label: 'Costos pagados', value: formatMoney(period.costsPaid!), to: links.costsPaid },
    { label: 'Costos no pagados', value: formatMoney(current.purchaseDebt!.total), note: 'Deuda total de compras · a hoy', to: links.purchaseDebt },
    { label: 'Costos totales', value: formatMoney(current.stockValue!), note: 'Stock a precio de costo · hoy', to: links.stockValue },
    { label: 'Falta stock', value: String(current.stockShortage!.total), note: shortageNote(current.stockShortage!), to: links.stockShortage },
  ]
}
