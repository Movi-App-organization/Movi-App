import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { ApiError, NetworkError } from '../lib/api'
import { readInsufficientStock } from '../lib/apiErrors'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../lib/errorMessage'
import { isUnconfirmed } from '../lib/saveFeedback'
import { memoryStorage } from '../test/memoryStorage'
import { createStockIn, createStockOut, searchVariants } from './stock-service'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// La API devuelve el movimiento completo: el servicio se queda con id, ref, createdAt y units.
const rawMovement = {
  id: 58, ref: 'C-0058', type: 'stock_in', status: 'active', reason: null, createdAt: '2026-12-18T13:00:00.000Z',
  user: { id: 1, name: 'Admin' }, items: [{ variantId: 9, quantity: 12 }], units: 12,
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  tokenStore.set('tok')
})
afterEach(() => {
  vi.unstubAllGlobals()
  tokenStore.clear()
})

const lastCall = (f: ReturnType<typeof vi.fn>) => {
  const [url, init] = f.mock.calls.at(-1) as [string, RequestInit]
  return { url, init, body: JSON.parse(init.body as string) }
}

describe('createStockIn', () => {
  it('manda POST /movements/stock-in con variantId numérico, unitCost siempre, price solo si viene y sin reason', async () => {
    const f = vi.fn().mockResolvedValue(json(201, rawMovement))
    vi.stubGlobal('fetch', f)
    const result = await createStockIn({ items: [{ variantId: '9', quantity: 12, unitCost: 0 }, { variantId: 10, quantity: 1, unitCost: 60, price: 150 }] })
    const { url, init, body } = lastCall(f)
    expect(new URL(url).pathname).toBe('/api/v1/movements/stock-in')
    expect(init.method).toBe('POST')
    expect(body).toEqual({ items: [{ variantId: 9, quantity: 12, unitCost: 0 }, { variantId: 10, quantity: 1, unitCost: 60, price: 150 }] })
    expect(result).toEqual({ id: 58, ref: 'C-0058', createdAt: '2026-12-18T13:00:00.000Z', units: 12 })
  })

  it('un corte de red es "sin confirmar": NetworkError con maybeSaved y el mensaje de revisar el historial', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const err = await createStockIn({ items: [{ variantId: 9, quantity: 1, unitCost: 60 }] }).catch((e) => e)
    expect(err).toBeInstanceOf(NetworkError)
    expect(isUnconfirmed(err)).toBe(true)
    expect(getErrorMessage(err)).toBe(NOT_CONFIRMED_MESSAGE)
  })

  it('422 de variante inactiva: el mensaje de la API, y no es "sin confirmar"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(422, { error: { code: 'VARIANT_INACTIVE', message: 'No se pueden comprar variantes inactivas' } })))
    const err = await createStockIn({ items: [{ variantId: 9, quantity: 1, unitCost: 60 }] }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(isUnconfirmed(err)).toBe(false)
    expect(getErrorMessage(err)).toBe('No se pueden comprar variantes inactivas')
  })
})

describe('compra con adicionales', () => {
  const items = [{ variantId: 9, quantity: 1, unitCost: 60 }]
  const sent = async (payload: Parameters<typeof createStockIn>[0]) => {
    const f = vi.fn().mockResolvedValue(json(201, rawMovement))
    vi.stubGlobal('fetch', f)
    await createStockIn(payload)
    return lastCall(f).body
  }

  it('manda extraCosts si hay, y no manda la clave si no hay', async () => {
    const extraCosts = [{ concept: 'Envío', amount: 500 }]
    expect(await sent({ items, extraCosts })).toEqual({ items, extraCosts })
    expect(await sent({ items })).not.toHaveProperty('extraCosts')
    expect(await sent({ items, extraCosts: [] })).not.toHaveProperty('extraCosts')
  })

  it('searchVariants lee purchaseCost, y no lo inventa', async () => {
    const hit = { variantId: 1, productName: 'Remera', label: 'M', code: 'C1', stock: 3, price: '2000.00' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, [{ ...hit, cost: '1200.00', purchaseCost: '1000.00' }, { ...hit, variantId: 2 }])))
    const [admin, seller] = await searchVariants('C')
    expect(admin).toMatchObject({ cost: 1200, purchaseCost: 1000 })
    expect(seller).not.toHaveProperty('purchaseCost')
  })
})

describe('createStockOut', () => {
  it('manda POST /movements/stock-out con motivo e ítems y devuelve ref y units', async () => {
    const f = vi.fn().mockResolvedValue(json(201, { ...rawMovement, id: 13, ref: 'E-0013', type: 'stock_out', units: 3 }))
    vi.stubGlobal('fetch', f)
    const result = await createStockOut({ reason: 'Rotura · se cayó', items: [{ variantId: 9, quantity: 3 }] })
    const { url, body } = lastCall(f)
    expect(new URL(url).pathname).toBe('/api/v1/movements/stock-out')
    expect(body).toEqual({ reason: 'Rotura · se cayó', items: [{ variantId: 9, quantity: 3 }] })
    expect(result).toMatchObject({ id: 13, ref: 'E-0013', units: 3 })
  })

  it('409 INSUFFICIENT_STOCK: el lector de la pantalla recibe el disponible de cada variante', async () => {
    const details = [{ variantId: 9, name: 'Remera · M', available: 2, requested: 5 }]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(409, { error: { code: 'INSUFFICIENT_STOCK', message: 'Stock insuficiente', details } })))
    const err = await createStockOut({ reason: 'Rotura', items: [{ variantId: 9, quantity: 5 }] }).catch((e) => e)
    expect(readInsufficientStock(err)).toEqual(details)
    expect(isUnconfirmed(err)).toBe(false)
  })

  it('403 del vendedor: "No tenés permiso para esta acción"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(403, { error: { code: 'FORBIDDEN', message: 'Acceso prohibido' } })))
    const err = await createStockOut({ reason: 'Rotura', items: [{ variantId: 9, quantity: 1 }] }).catch((e) => e)
    expect(getErrorMessage(err)).toBe('No tenés permiso para esta acción')
  })
})

describe('compra con proveedor y pagos', () => {
  const items = [{ variantId: 9, quantity: 1, unitCost: 60 }]
  const sent = async (payload: Parameters<typeof createStockIn>[0]) => {
    const f = vi.fn().mockResolvedValue(json(201, rawMovement))
    vi.stubGlobal('fetch', f)
    await createStockIn(payload)
    return lastCall(f).body
  }

  it('manda supplierName, payment y el pago de cada adicional; sin ellos, ninguna clave', async () => {
    const payment = { method: 'cash' as const, amount: 60 }
    const extraCosts = [{ concept: 'Envío', amount: 500, payment: { method: 'debit' as const, amount: 100 } }]
    expect(await sent({ items, extraCosts, supplierName: 'Textil Sur', payment })).toEqual({ items, extraCosts, supplierName: 'Textil Sur', payment })
    expect(await sent({ items })).toEqual({ items })
  })
})
