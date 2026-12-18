import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, TimeoutError } from './api'
import { findRecentlyCreated, findSavedEdit, isUnconfirmed, lastHistoryId, refreshAfterUnconfirmed } from './saveFeedback'

describe('isUnconfirmed', () => {
  it('solo un corte de red o un timeout de un guardado', () => {
    expect(isUnconfirmed(new NetworkError(true))).toBe(true)
    expect(isUnconfirmed(new TimeoutError(true))).toBe(true)
    expect(isUnconfirmed(new NetworkError(false))).toBe(false)
    expect(isUnconfirmed(new ApiError(500, { code: 'X', message: 'x' }))).toBe(false)
    expect(isUnconfirmed(new Error('x'))).toBe(false)
  })
})

describe('lastHistoryId', () => {
  it('es el id más alto', () => {
    expect(lastHistoryId([{ id: 5 }, { id: 9 }, { id: 7 }])).toBe(9)
    expect(lastHistoryId([])).toBeNull()
  })
})

describe('findSavedEdit', () => {
  const history = [
    { id: 95, type: 'product_edit', userId: 7, reason: 'Conteo físico' },
    { id: 90, type: 'stock_in', userId: 7, reason: 'Conteo físico' },
    { id: 80, type: 'product_edit', userId: 7, reason: 'Aumento' },
  ]
  const attempt = { lastKnownId: 90, userId: 7, reason: 'Conteo físico' }

  it('reconoce una edición posterior, del mismo usuario y con el mismo motivo', () => {
    expect(findSavedEdit(history, attempt)).toBe(true)
  })
  it('compara el motivo sin espacios al principio ni al final', () => {
    expect(findSavedEdit(history, { ...attempt, reason: '  Conteo físico  ' })).toBe(true)
    expect(findSavedEdit([{ ...history[0], reason: ' Conteo físico ' }], attempt)).toBe(true)
  })
  it('no cuenta ediciones anteriores o iguales a la última conocida', () => {
    expect(findSavedEdit(history, { ...attempt, lastKnownId: 95 })).toBe(false)
    expect(findSavedEdit(history, { ...attempt, reason: 'Aumento' })).toBe(false)
  })
  it('no cuenta otro usuario, otro motivo ni otro tipo de movimiento', () => {
    expect(findSavedEdit(history, { ...attempt, userId: 8 })).toBe(false)
    expect(findSavedEdit(history, { ...attempt, reason: 'Otro' })).toBe(false)
    expect(findSavedEdit([{ id: 99, type: 'stock_in', userId: 7, reason: 'Conteo físico' }], attempt)).toBe(false)
  })
  it('sin movimientos conocidos al abrir, cualquier edición propia con ese motivo cuenta', () => {
    expect(findSavedEdit(history, { ...attempt, lastKnownId: null })).toBe(true)
  })
  it('el motivo es sensible a mayúsculas, como lo guarda la API', () => {
    expect(findSavedEdit(history, { ...attempt, reason: 'conteo físico' })).toBe(false)
  })
})

describe('findRecentlyCreated', () => {
  const now = Date.parse('2026-12-17T15:00:00Z')
  const search = vi.fn(async () => [
    { id: 1, name: 'Remera básica' },
    { id: 2, name: 'Remera básica azul' },
    { id: 3, name: 'REMERA BASICA' },
  ])

  it('devuelve el producto con ese nombre (sin mayúsculas ni tildes) creado en los últimos minutos', async () => {
    const detail = vi.fn(async (id: number | string) => ({ createdAt: id === 3 ? '2026-12-17T14:58:00Z' : '2026-11-01T10:00:00Z' }))
    await expect(findRecentlyCreated('Remera básica', now, { search, detail })).resolves.toBe(3)
    expect(detail).not.toHaveBeenCalledWith(2) // otro nombre: no se consulta
  })
  it('un producto del mismo nombre pero viejo no cuenta', async () => {
    const detail = async () => ({ createdAt: '2026-11-01T10:00:00Z' })
    await expect(findRecentlyCreated('Remera básica', now, { search, detail })).resolves.toBeNull()
  })
  it('tolera un reloj del dispositivo algo adelantado', async () => {
    const detail = async () => ({ createdAt: '2026-12-17T14:56:00Z' }) // 4 min antes del intento
    await expect(findRecentlyCreated('Remera básica', now, { search, detail })).resolves.toBe(1)
  })
  it('si no se puede consultar, devuelve null (el aviso queda como está)', async () => {
    const boom = async (): Promise<never> => {
      throw new NetworkError(false)
    }
    await expect(findRecentlyCreated('x', now, { search: boom, detail: async () => null })).resolves.toBeNull()
  })
})

describe('refreshAfterUnconfirmed', () => {
  it('invalida las consultas y devuelve lo que trae el fetcher', async () => {
    const qc = new QueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')
    await expect(refreshAfterUnconfirmed(qc, [['product', '1'], ['products']], async () => 'ok')).resolves.toBe('ok')
    expect(spy).toHaveBeenCalledTimes(2)
  })
  it('si el fetcher falla, devuelve null', async () => {
    const qc = new QueryClient()
    await expect(
      refreshAfterUnconfirmed(qc, [['products']], async () => {
        throw new NetworkError(false)
      }),
    ).resolves.toBeNull()
  })
})
