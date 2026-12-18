import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { ApiError, NetworkError } from '../lib/api'
import { readInsufficientStock, readTotalChanged } from '../lib/apiErrors'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../lib/errorMessage'
import { isUnconfirmed } from '../lib/saveFeedback'
import { memoryStorage } from '../test/memoryStorage'
import type { SaleLine } from '../types/sales'
import { createSale } from './sales-service'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const lines: SaleLine[] = [
  { variantId: 7, productName: 'Remera', label: 'M', code: 'C7', stock: 5, price: 2500, quantity: 2, discount: { type: 'percent', value: 0 } },
]
const payload = {
  lines,
  general: { type: 'percent' as const, value: 0 },
  customer: { name: 'Juana', phone: '+5491155551234' },
  deliveryStatus: 'delivered' as const,
  payments: [{ method: 'cash' as const, amount: 5000 }],
}

const rawSale = {
  id: 249, number: 'V-0249', createdAt: '2026-12-18T14:00:00.000Z', customerName: 'Juana',
  items: [{ productName: 'Remera', values: [{ value: 'M' }], quantity: 2, lineTotal: '5000.00' }],
  total: '5000.00', paidAmount: '5000.00', balance: '0.00', paymentStatus: 'paid', delivery: { status: 'delivered' },
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

describe('createSale', () => {
  it('manda POST /sales con expectedTotal y devuelve el recibo real', async () => {
    const f = vi.fn().mockResolvedValue(json(201, rawSale))
    vi.stubGlobal('fetch', f)
    const receipt = await createSale(payload)
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(new URL(url).pathname).toBe('/api/v1/sales')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({
      items: [{ variantId: 7, quantity: 2 }],
      expectedTotal: 5000,
      delivered: true,
      customerName: 'Juana',
      customerPhone: '+5491155551234',
      payments: [{ method: 'cash', amount: 5000 }],
    })
    expect(receipt.result.number).toBe('V-0249')
    expect(receipt.pendingLabel).toBeNull()
  })

  it('409 TOTAL_CHANGED: se lee el total y los precios nuevos en pesos', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(409, {
      error: { code: 'TOTAL_CHANGED', message: 'El total de la venta cambió', details: { total: '5400.00', items: [{ variantId: 7, unitPrice: '2700.00' }] } },
    })))
    const err = await createSale(payload).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(isUnconfirmed(err)).toBe(false)
    expect(readTotalChanged(err)).toEqual({ total: 5400, prices: [{ variantId: 7, unitPrice: 2700 }] })
    expect(readInsufficientStock(err)).toEqual([])
  })

  it('409 INSUFFICIENT_STOCK: se lee el disponible y no es TOTAL_CHANGED', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(409, {
      error: { code: 'INSUFFICIENT_STOCK', message: 'Stock insuficiente', details: [{ variantId: 7, name: 'Remera · M', available: 1, requested: 2 }] },
    })))
    const err = await createSale(payload).catch((e) => e)
    expect(readInsufficientStock(err)).toEqual([{ variantId: 7, name: 'Remera · M', available: 1, requested: 2 }])
    expect(readTotalChanged(err)).toBeNull()
  })

  it('corte de red: sin confirmar, con el mensaje de revisar el historial', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const err = await createSale(payload).catch((e) => e)
    expect(err).toBeInstanceOf(NetworkError)
    expect(isUnconfirmed(err)).toBe(true)
    expect(getErrorMessage(err)).toBe(NOT_CONFIRMED_MESSAGE)
  })

  it('422 de variante inactiva muestra el mensaje de la API y no es sin confirmar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(422, { error: { code: 'VARIANT_INACTIVE', message: 'No se pueden vender variantes inactivas' } })))
    const err = await createSale(payload).catch((e) => e)
    expect(isUnconfirmed(err)).toBe(false)
    expect(getErrorMessage(err)).toBe('No se pueden vender variantes inactivas')
  })
})
