/** A dónde lleva cada bloque del Inicio. El total de la lista tiene que coincidir con el del bloque. */
export function dashboardLinks({ from, to }: { from: string; to: string }) {
  const dates = `fecha=custom&desde=${from}&hasta=${to}`
  // fecha=custom sin desde/hasta = todas las fechas (si no, Movimientos aplica "Últimos 7 días").
  const allDates = 'fecha=custom'
  return {
    sales: `/movimientos?tipo=sale&${dates}&excludeExchange=1`,
    pending: `/movimientos?tipo=pending&${allDates}`,
    collected: `/movimientos?${dates}&collected=1`,
    costsPaid: `/movimientos?${dates}&purchasePaid=1`,
    purchaseDebt: `/movimientos?tipo=purchase_unpaid&${allDates}`,
    stockValue: '/productos',
    stockShortage: '/productos?stock=low',
  }
}
