import type { MovementsPage, MovementUser, SearchMovementsParams } from '../types/movements'

export async function searchMovements(params: SearchMovementsParams): Promise<MovementsPage> {
  // TODO(api): GET /movements?q=&type=&from=&to=&userId=&cursor=
  //   · Orden: más nuevo primero, paginado por cursor. Responde { items, nextCursor, total }.
  //   · q: la API busca por número, cliente o producto IGNORANDO TILDES y mayúsculas
  //     (el front manda el texto tal cual).
  //   · type: all | sale | return | stock_in | stock_out | product (alta + edición) |
  //     pending (ventas activas no saldadas: sin cobrar completo o sin entregar) | voided.
  //   · from / to: fechas YYYY-MM-DD inclusivas, en America/Argentina/Mendoza. Pueden faltar.
  //   · Cada item: { id, ref, type, status, detail, amount, units, userName, createdAt }
  //     más, solo en ventas, { paymentStatus, deliveryStatus, balance } (el resto va en null).
  //   · amount de una devolución = diferencia con signo: 0 sin diferencia, >0 se cobró,
  //     <0 se reintegró (una devolución de dinero pura es negativa).
  void params
  return { items: [], nextCursor: null, total: 0 }
}

export async function listMovementUsers(): Promise<MovementUser[]> {
  // TODO(api): GET /users → { id, name }[] del negocio (solo admin).
  return []
}
