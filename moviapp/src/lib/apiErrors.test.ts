import { describe, expect, it } from 'vitest'
import { ApiError, NetworkError, TimeoutError } from './api'
import { readInsufficientStock } from './apiErrors'
import {
  FORBIDDEN_MESSAGE,
  getErrorMessage,
  getLoginErrorMessage,
  NOT_CONFIRMED_MESSAGE,
  NO_CONNECTION_MESSAGE,
} from './errorMessage'

const err = (status: number, code: string, message = 'msg de la API', details?: unknown) =>
  new ApiError(status, { code, message, details })

describe('readInsufficientStock', () => {
  it('lee code INSUFFICIENT_STOCK con requested', () => {
    const e = err(409, 'INSUFFICIENT_STOCK', 'x', [{ variantId: 3, name: 'Remera M', available: 1, requested: 4 }])
    expect(readInsufficientStock(e)).toEqual([{ variantId: 3, name: 'Remera M', available: 1, requested: 4 }])
  })
  it('ignora otros 409 aunque traigan details', () => {
    expect(readInsufficientStock(err(409, 'SALE_HAS_RETURNS', 'x', [{ id: 1, ref: 'D-1' }]))).toEqual([])
    expect(readInsufficientStock(err(409, 'LOCK_CONFLICT'))).toEqual([])
  })
  it('descarta entradas mal formadas y errores que no son de la API', () => {
    const e = err(409, 'INSUFFICIENT_STOCK', 'x', [{ variantId: 1, name: 'A', available: 0 }, null, 'x'])
    expect(readInsufficientStock(e)).toEqual([])
    expect(readInsufficientStock(new Error('x'))).toEqual([])
  })
})

describe('getErrorMessage', () => {
  it('403, 409, 422, 429 y 400', () => {
    expect(getErrorMessage(err(403, 'FORBIDDEN'))).toBe(FORBIDDEN_MESSAGE)
    expect(getErrorMessage(err(409, 'X', 'Ya existe'))).toBe('Ya existe')
    expect(getErrorMessage(err(422, 'X', 'No se puede'))).toBe('No se puede')
    expect(getErrorMessage(err(429, 'RATE', 'Demasiados intentos'))).toBe('Demasiados intentos')
    expect(getErrorMessage(err(400, 'BAD', 'Pedido inválido'))).toBe('Pedido inválido')
  })
  it('VALIDATION_ERROR muestra el primer details[].message', () => {
    const e = err(400, 'VALIDATION_ERROR', 'Datos de entrada inválidos', [{ path: 'reason', message: 'Mínimo 3 caracteres' }])
    expect(getErrorMessage(e)).toBe('Mínimo 3 caracteres')
  })
  it('500 y desconocidos usan el fallback', () => {
    expect(getErrorMessage(err(500, 'INTERNAL'), 'Falló')).toBe('Falló')
    expect(getErrorMessage(new Error('boom'), 'Falló')).toBe('Falló')
  })
  it('red caída o timeout al guardar: no sabemos si se guardó', () => {
    expect(getErrorMessage(new NetworkError(true))).toBe(NOT_CONFIRMED_MESSAGE)
    expect(getErrorMessage(new TimeoutError(true))).toBe(NOT_CONFIRMED_MESSAGE)
    expect(getErrorMessage(new NetworkError(false))).toBe(NO_CONNECTION_MESSAGE)
  })
  it('login sin red nunca dice "No pudimos confirmar si se guardó"', () => {
    expect(getLoginErrorMessage(new NetworkError(true))).toBe('No hay conexión. Intentá de nuevo')
    expect(getLoginErrorMessage(err(401, 'INVALID_CREDENTIALS', 'Credenciales inválidas'))).toBe('Credenciales inválidas')
  })
})
