import { ApiNotConnectedError } from '../lib/errors'
import type { CreateReturnPayload, ReturnResult, SaleDetail, SaleSummary } from '../types/returns'

/** Ventas recientes (activas, de la más nueva a la más vieja) o búsqueda por número / cliente. */
export async function searchSales(params: { q: string; limit: number }): Promise<SaleSummary[]> {
  // TODO(api): GET /sales?status=active&q=<número o cliente, sin importar tildes>&limit=<n>&order=createdAt:desc
  void params
  return []
}

export async function getSale(id: string | number): Promise<SaleDetail> {
  // TODO(api): GET /sales/:id → incluye subtotal, líneas con `returned` y estados de pago/entrega.
  void id
  throw new ApiNotConnectedError('GET /sales/:id')
}

export async function createReturn(payload: CreateReturnPayload): Promise<ReturnResult> {
  // TODO(api): POST /returns
  //   409 SALE_NOT_SETTLED: la venta no está activa, pagada y entregada.
  //   409 INSUFFICIENT_STOCK: details = [{ variantId, available }] (stock del reemplazo).
  //
  // TODO(api) CAMBIO PENDIENTE: agregar `exchange.applyOriginalDiscount`.
  //   Hoy la venta de reemplazo descuenta solo el crédito y cobra el resto. Con
  //   applyOriginalDiscount = true, el backend debe aplicar a la venta de reemplazo la misma
  //   proporción total/subtotal de la venta original (floor al peso) ANTES de descontar el crédito:
  //     replacementNet = floor(replacementSubtotal × total / subtotal)
  //   El front solo previsualiza; el monto final lo devuelve la API (replacementNet, charged,
  //   refunded), y si vienen en la respuesta mandan sobre la previsualización.
  void payload
  throw new ApiNotConnectedError('POST /returns')
}
