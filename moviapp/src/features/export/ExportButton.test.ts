import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TimeoutError } from '../../lib/api'
import { DOWNLOAD_ERROR_MESSAGE } from '../../lib/errorMessage'
import { saveBlob } from '../../lib/saveBlob'
import { ExportButton } from './ExportButton'
import { runDownload } from './runDownload'

const auth = vi.hoisted(() => ({ role: 'admin' }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ session: { role: auth.role } }) }))
vi.mock('../../components/ui/useToast', () => ({ useToast: () => ({ show: vi.fn() }) }))
vi.mock('../../lib/saveBlob', () => ({ saveBlob: vi.fn() }))

const html = (props: Partial<Parameters<typeof ExportButton>[0]>) =>
  renderToStaticMarkup(createElement(ExportButton, { label: 'Exportar', download: vi.fn(), ...props }))

beforeEach(() => {
  auth.role = 'admin'
  vi.clearAllMocks()
})

describe('ExportButton', () => {
  it('solo ícono: lleva aria-label y title', () => {
    const markup = html({ look: 'icon', title: 'Exporta con los filtros actuales' })
    expect(markup).toContain('aria-label="Exportar"')
    expect(markup).toContain('title="Exporta con los filtros actuales"')
    expect(markup).not.toContain('>Exportar<')
  })

  it('con texto: muestra la etiqueta', () => {
    expect(html({ look: 'button' })).toContain('Exportar</button>')
    expect(html({ look: 'link', label: 'Exportar historial' })).toContain('Exportar historial</button>')
  })

  it.each(['button', 'icon', 'link'] as const)('al vendedor no se le muestra (%s)', (look) => {
    auth.role = 'seller'
    expect(html({ look })).toBe('')
  })
})

describe('runDownload', () => {
  it('guarda el archivo con su nombre', async () => {
    const blob = new Blob(['x'])
    const onError = vi.fn()
    await runDownload(() => Promise.resolve({ blob, filename: 'a.csv' }), onError)
    expect(saveBlob).toHaveBeenCalledWith(blob, 'a.csv')
    expect(onError).not.toHaveBeenCalled()
  })

  it('si falla, avisa y no guarda nada', async () => {
    const onError = vi.fn()
    await runDownload(() => Promise.reject(new TimeoutError(false)), onError)
    expect(onError).toHaveBeenCalledWith(DOWNLOAD_ERROR_MESSAGE)
    expect(saveBlob).not.toHaveBeenCalled()
  })
})
