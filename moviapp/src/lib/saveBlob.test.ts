import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveBlob } from './saveBlob'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('saveBlob', () => {
  it('baja el archivo con su nombre y libera la URL después del clic', () => {
    vi.useFakeTimers()
    const steps: string[] = []
    const link = { href: '', download: '', click: () => steps.push('click'), remove: () => steps.push('remove') }
    vi.stubGlobal('document', { createElement: () => link, body: { append: () => steps.push('append') } })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:1')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void steps.push(`revoke ${url}`))

    saveBlob(new Blob(['x']), 'movimientos.csv')
    vi.runAllTimers()

    expect(link).toMatchObject({ href: 'blob:1', download: 'movimientos.csv' })
    expect(steps).toEqual(['append', 'click', 'remove', 'revoke blob:1'])
  })
})
