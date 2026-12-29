import { describe, expect, it } from 'vitest'
import { cleanDigits, toForm, toggleThreshold, toSettings, typeThreshold } from './settingsForm'

const off = toForm({ lowStockThreshold: 0, suggestedMarkup: 60 })

describe('formulario de configuración', () => {
  it('solo dígitos, hasta 3', () => expect([cleanDigits('-1.5a'), cleanDigits('1000')]).toEqual(['15', '100']))
  it('activar con el campo vacío pone 1', () => expect(toggleThreshold(off)).toMatchObject({ thresholdOn: true, threshold: '1' }))
  it('escribir 0 apaga el interruptor', () => expect(typeThreshold(toggleThreshold(off), '0').thresholdOn).toBe(false))
  it('guardar desactivado manda 0', () => expect(toSettings(off)).toEqual({ lowStockThreshold: 0, suggestedMarkup: 60 }))
  it('activado y vacío no se puede guardar; ganancia vacía es 0', () => {
    expect(toSettings(typeThreshold(toggleThreshold(off), ''))).toBeNull()
    expect(toSettings({ ...off, markup: '' })).toEqual({ lowStockThreshold: 0, suggestedMarkup: 0 })
  })
})
