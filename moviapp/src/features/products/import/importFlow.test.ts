import { describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, TimeoutError } from '../../../lib/api'
import { NOT_CONFIRMED_MESSAGE } from '../../../lib/errorMessage'
import type { ImportPreview, ImportRow } from '../../../types/import'
import { CHECK_ERROR_MESSAGE, checkRows, confirmRows, runOnce } from './importFlow'

const rows: ImportRow[] = [{ row: 2, producto: 'A', categoria: 'R', attributes: {}, precio: '1', costo: '1', stock: '1' }]
const preview: ImportPreview = { ok: true, summary: { products: 1, variants: 1, units: 1, newAttributes: [], newValues: [] }, errors: [] }
const fails = (err: unknown) => vi.fn().mockRejectedValue(err)
const apiError = (status: number, code: string, details?: unknown) => new ApiError(status, { code, message: `msg ${code}`, details })

describe('checkRows', () => {
  it('con respuesta: vista previa', async () => {
    expect(await checkRows(rows, vi.fn().mockResolvedValue(preview))).toEqual({ step: 'preview', rows, preview })
  })

  it.each([new NetworkError(true), new TimeoutError(true)])('sin respuesta no habla de guardados (%s)', async (err) => {
    expect(await checkRows(rows, fails(err))).toEqual({ step: 'checkFailed', rows, message: CHECK_ERROR_MESSAGE })
  })
})

describe('confirmRows', () => {
  it('guardado: éxito', async () => {
    const result = { ok: true, summary: preview.summary, stockInRef: 'C-0007' }
    const invalidate = vi.fn()
    expect(await confirmRows(rows, preview, vi.fn().mockResolvedValue(result), invalidate)).toEqual({ step: 'done', result })
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it.each([new NetworkError(true), new TimeoutError(true), apiError(500, 'INTERNAL_ERROR'), apiError(502, 'UNKNOWN_ERROR')])(
    'sin saber si se guardó: no reintenta y refresca (%s)',
    async (err) => {
      const confirm = fails(err)
      const invalidate = vi.fn()
      expect(await confirmRows(rows, preview, confirm, invalidate)).toEqual({ step: 'unconfirmed', message: NOT_CONFIRMED_MESSAGE })
      expect(confirm).toHaveBeenCalledTimes(1)
      expect(invalidate).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    [400, 'IMPORT_INVALID'],
    [409, 'DUPLICATE'],
  ])('%i %s: vuelve a la vista previa con los errores de la API', async (status, code) => {
    const errors = [{ row: 2, field: 'producto', code: 'DUPLICATE', message: 'Ya existe' }]
    const invalidate = vi.fn()
    const state = await confirmRows(rows, preview, fails(apiError(status, code, errors)), invalidate)
    expect(state).toEqual({ step: 'preview', rows, preview: { ...preview, ok: false, errors } })
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('409 LOCK_CONFLICT: sigue en la vista previa con el aviso, y se puede confirmar de nuevo', async () => {
    const state = await confirmRows(rows, preview, fails(apiError(409, 'LOCK_CONFLICT')), vi.fn())
    expect(state).toEqual({ step: 'preview', rows, preview, notice: 'msg LOCK_CONFLICT' })
  })
})

describe('runOnce', () => {
  it('mientras hay uno en curso, los demás no hacen nada', async () => {
    const lock = { current: false }
    let release = () => {}
    const action = vi.fn(() => new Promise<void>((resolve) => (release = resolve)))
    const first = runOnce(lock, action)
    void runOnce(lock, action)
    expect(action).toHaveBeenCalledTimes(1)
    release()
    await first
    void runOnce(lock, action)
    expect(action).toHaveBeenCalledTimes(2)
  })
})
