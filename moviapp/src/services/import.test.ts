import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiDownload, apiFetch, IMPORT_TIMEOUT_MS } from '../lib/api'
import { confirmImport, downloadImportTemplate, previewImport } from './import-service'

vi.mock('../lib/api', async (original) => ({ ...(await original()), apiFetch: vi.fn(), apiDownload: vi.fn() }))

beforeEach(() => vi.clearAllMocks())

describe('import-service', () => {
  const rows = [{ row: 2, producto: 'A', categoria: 'R', attributes: {}, precio: '1', costo: '1', stock: '' }]

  it('plantilla', async () => {
    await downloadImportTemplate()
    expect(apiDownload).toHaveBeenCalledWith('/products/import/template')
  })

  it('vista previa solo filas, confirmación además las categorías aprobadas; 60 s', async () => {
    await previewImport(rows)
    await confirmImport(rows, ['Camperas'])
    expect(IMPORT_TIMEOUT_MS).toBe(60_000)
    const options = { method: 'POST', body: { rows }, timeoutMs: IMPORT_TIMEOUT_MS }
    expect(apiFetch).toHaveBeenNthCalledWith(1, '/products/import?dryRun=true', options)
    expect(apiFetch).toHaveBeenNthCalledWith(2, '/products/import', { ...options, body: { rows, createCategories: ['Camperas'] } })
  })
})
