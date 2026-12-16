import { ApiNotConnectedError } from '../lib/errors'
import type { ListVoidedParams, VoidedPage } from '../types/trash'

export async function listVoided(params: ListVoidedParams): Promise<VoidedPage> {
  // TODO(api): GET /movements?status=voided&q=&type=&cursor=   (solo admin; más reciente primero)
  //   · q: busca por número, producto o motivo de anulación IGNORANDO TILDES y mayúsculas
  //     (el front manda el texto tal cual).
  //   · type: all | sale | stock_in | stock_out | return | product (edición + alta).
  //   · Responde { items, nextCursor, total }. Cada item: { id, ref, type, detail, amount, units,
  //     createdAt, userName, voidReason, voidedBy, voidedAt, stockDelta: [{ name, delta }] }.
  //     `stockDelta` son los cambios de stock que se aplican al recuperar (negativo descuenta).
  void params
  return { items: [], nextCursor: null, total: 0 }
}

export async function restoreMovement(id: string | number): Promise<void> {
  // TODO(api): POST /movements/:id/restore   (solo admin)
  //   409 INSUFFICIENT_STOCK: no alcanza el stock para volver a aplicar el movimiento
  //       → details: [{ variantId, name, available, required }]. No se recupera nada.
  //   409 MOVEMENT_NOT_VOIDED (o el código que defina): ya lo habían recuperado; el front
  //       refetchea y avisa "Ya estaba recuperado".
  //   El servidor vuelve a aplicar el efecto en el stock; el front solo lo describe.
  void id
  throw new ApiNotConnectedError('POST /movements/:id/restore')
}
