import { describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, TimeoutError } from '../../../lib/api'
import { NOT_CONFIRMED_MESSAGE } from '../../../lib/errorMessage'
import type { ImportPreview, ImportRow } from '../../../types/import'
import { CHECK_ERROR_MESSAGE, checkSelection, confirmRows, excludeCategories, latestOnly, newSelection, runOnce } from './importFlow'
import type { ImportState, PreviewState } from './importFlow'

const row = (n: number, producto: string, categoria: string): ImportRow => ({
  row: n, producto, categoria, attributes: {}, precio: '1', costo: '1', stock: '1',
})
const rows = [row(2, 'A', 'Remeras'), row(3, 'B', 'Camperas'), row(5, 'C', 'Gorras')]
const categories = [{ name: 'Camperas', products: 1 }, { name: 'Gorras', products: 1 }]
const summary = { products: 3, variants: 3, units: 3, newCategories: categories, newAttributes: [], newValues: [] }
const preview: ImportPreview = { ok: true, summary, errors: [] }
const fails = (err: unknown) => vi.fn().mockRejectedValue(err)
const apiError = (status: number, code: string, details?: unknown) => new ApiError(status, { code, message: `msg ${code}`, details })
const previewState: PreviewState = {
  step: 'preview', selection: { allRows: rows, categories, unchecked: [] }, rows, preview,
}

describe('excludeCategories', () => {
  it('saca las filas de las categorías desmarcadas, sin mayúsculas ni tildes, conservando los números', () => {
    expect(excludeCategories([...rows, row(6, 'D', ' CÁMPERAS ')], ['camperas']).map((r) => r.row)).toEqual([2, 5])
  })

  it('un producto con una fila en una desmarcada sale entero', () => {
    const mixed = [row(2, 'Parka', 'Remeras'), row(3, 'PARKA ', 'Camperas'), row(4, 'Otra', 'Remeras'), row(5, '', 'Camperas')]
    expect(excludeCategories(mixed, ['camperas']).map((r) => r.row)).toEqual([4])
  })

  it('sin desmarcadas quedan todas', () => {
    expect(excludeCategories(rows, [])).toEqual(rows)
  })
})

describe('checkSelection', () => {
  it('la primera revisión guarda la lista de categorías nuevas', async () => {
    const check = vi.fn().mockResolvedValue(preview)
    expect(await checkSelection(newSelection(rows), check)).toEqual(previewState)
    expect(check).toHaveBeenCalledWith(rows)
  })

  it('al desmarcar revisa sin esas filas y la lista sigue completa', async () => {
    const check = vi.fn().mockResolvedValue({ ...preview, summary: { ...summary, products: 2, newCategories: [categories[1]] } })
    const selection = { allRows: rows, categories, unchecked: ['camperas'] }
    const state = await checkSelection(selection, check)
    expect(check).toHaveBeenCalledWith([rows[0], rows[2]])
    expect(state).toMatchObject({ step: 'preview', selection: { categories } })
  })

  it('si no queda ningún producto, no llama a la API', async () => {
    const check = vi.fn()
    const only = [row(2, 'B', 'Camperas')]
    const state = await checkSelection({ allRows: only, categories, unchecked: ['camperas'] }, check)
    expect(check).not.toHaveBeenCalled()
    expect(state).toMatchObject({ step: 'preview', rows: [], preview: { summary: { products: 0, newCategories: [] }, errors: [] } })
  })

  it.each([new NetworkError(true), new TimeoutError(true)])('sin respuesta no habla de guardados (%s)', async (err) => {
    const selection = newSelection(rows)
    expect(await checkSelection(selection, fails(err))).toEqual({ step: 'checkFailed', selection, message: CHECK_ERROR_MESSAGE })
  })
})

describe('latestOnly', () => {
  const state = (message: string): ImportState => ({ step: 'start', error: message })
  const deferred = () => {
    let resolve: (value: ImportState) => void = () => {}
    const promise = new Promise<ImportState>((r) => (resolve = r))
    return { promise, resolve }
  }

  it('una respuesta que llega tarde, de un pedido anterior, se descarta', async () => {
    const apply = vi.fn()
    const latest = latestOnly(apply)
    const old = deferred()
    const last = deferred()
    const first = latest.run(old.promise)
    const second = latest.run(last.promise)
    last.resolve(state('última'))
    old.resolve(state('vieja'))
    await Promise.all([first, second])
    expect(apply.mock.calls).toEqual([[state('última')]])
  })

  it('cancel descarta lo que esté en vuelo', async () => {
    const apply = vi.fn()
    const latest = latestOnly(apply)
    const pending = deferred()
    const running = latest.run(pending.promise)
    latest.cancel()
    pending.resolve(state('x'))
    await running
    expect(apply).not.toHaveBeenCalled()
  })
})

describe('confirmRows', () => {
  it('manda las filas que quedan y solo las categorías marcadas', async () => {
    const result = { ok: true, summary, stockInRef: 'C-0007' }
    const confirm = vi.fn().mockResolvedValue(result)
    const invalidate = vi.fn()
    const state = { ...previewState, rows: [rows[0], rows[2]], selection: { ...previewState.selection, unchecked: ['camperas'] } }
    expect(await confirmRows(state, confirm, invalidate)).toEqual({ step: 'done', result })
    expect(confirm).toHaveBeenCalledWith([rows[0], rows[2]], ['Gorras'])
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it.each([new NetworkError(true), new TimeoutError(true), apiError(500, 'INTERNAL_ERROR'), apiError(502, 'UNKNOWN_ERROR')])(
    'sin saber si se guardó: no reintenta y refresca (%s)',
    async (err) => {
      const confirm = fails(err)
      const invalidate = vi.fn()
      expect(await confirmRows(previewState, confirm, invalidate)).toEqual({ step: 'unconfirmed', message: NOT_CONFIRMED_MESSAGE })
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
    const state = await confirmRows(previewState, fails(apiError(status, code, errors)), invalidate)
    expect(state).toEqual({ ...previewState, preview: { ...preview, ok: false, errors } })
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('409 LOCK_CONFLICT: sigue en la vista previa con el aviso', async () => {
    const state = await confirmRows(previewState, fails(apiError(409, 'LOCK_CONFLICT')), vi.fn())
    expect(state).toEqual({ ...previewState, notice: 'msg LOCK_CONFLICT' })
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
