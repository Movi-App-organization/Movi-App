import { ApiNotConnectedError } from '../lib/errors'
import type { AddPaymentPayload, MovementDetail, VoidPayload } from '../types/movement-detail'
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

export async function getMovement(id: string | number): Promise<MovementDetail | null> {
  // TODO(api): GET /movements/:id → MovementDetail (ver types/movement-detail.ts). 404 → resolver null.
  //   · Una venta trae `payments`, `balance`, estados de pago/entrega, `activeReturns` (devoluciones
  //     activas sobre ella) y, si es la venta de reemplazo de un cambio, `originReturn`.
  //   · `timeline` ordenado del más viejo al más nuevo (creado, cobros, entregada, anulado).
  void id
  throw new ApiNotConnectedError('GET /movements/:id')
}

export async function addSalePayment(saleId: string | number, payload: AddPaymentPayload): Promise<void> {
  // TODO(api): POST /sales/:id/payments { method, amount }  (1 ≤ amount ≤ saldo, pesos enteros)
  //   409 BALANCE_CHANGED: otro usuario cobró mientras tanto → details: { balance } (saldo actual).
  //   409 SALE_ALREADY_PAID: la venta ya estaba saldada.
  void saleId
  void payload
  throw new ApiNotConnectedError('POST /sales/:id/payments')
}

export async function markSaleDelivered(saleId: string | number): Promise<void> {
  // TODO(api): POST /sales/:id/deliver
  //   409 SALE_ALREADY_DELIVERED: ya estaba marcada como entregada.
  void saleId
  throw new ApiNotConnectedError('POST /sales/:id/deliver')
}

export async function voidMovement(id: string | number, payload: VoidPayload): Promise<void> {
  // TODO(api): POST /movements/:id/void { reason }  (solo admin, motivo de 1 a 255 caracteres)
  //   409 SALE_HAS_RETURNS: la venta tiene devoluciones activas → details: [{ id, ref }].
  //   409 SALE_IS_EXCHANGE_REPLACEMENT (o el código que defina): es la venta de reemplazo de un
  //       cambio; solo se anula anulando la devolución → details: [{ id, ref }] de esa devolución.
  //   El servidor revierte el efecto en el stock y los cobros; el front solo lo describe.
  void id
  void payload
  throw new ApiNotConnectedError('POST /movements/:id/void')
}
