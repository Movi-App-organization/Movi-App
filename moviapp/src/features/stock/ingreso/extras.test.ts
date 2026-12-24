import { describe, expect, it } from 'vitest'
import type { ExtraCost } from '../../../types/stock'
import { extraErrors, extraPerUnit, extrasTotal, hasExtraError, parseExtras, toExtraPayload } from './extras'

const extra = (concept: string, amount: string): ExtraCost => ({ id: 'e1', concept, amount })

describe('extraPerUnit', () => {
  it.each([
    [22000, 3, 7350],
    [570, 1, 550],
    [570, 3, 200],
    [7320, 1, 7300],
    [25, 1, 50], // empate: sube
    [500, 30, 0],
  ])('%i entre %i unidades = %i', (amount, units, expected) => {
    expect(extraPerUnit([extra('Envío', String(amount))], units)).toBe(expected)
  })

  it('suma antes de ajustar; sin adicionales o sin unidades es 0', () => {
    expect(extraPerUnit([extra('Envío', '20'), extra('Bolsas', '20')], 1)).toBe(50)
    expect(extraPerUnit([], 5)).toBe(0)
    expect(extraPerUnit([extra('Envío', '500')], 0)).toBe(0)
  })
})

describe('errores y payload', () => {
  it('sin concepto, sin monto, monto 0 y con decimales', () => {
    expect(extraErrors(extra(' ', '500'))).toEqual({ concept: 'Ingresá el concepto.', amount: undefined })
    expect(extraErrors(extra('Envío', '')).amount).toBe('Ingresá el monto.')
    expect(extraErrors(extra('Envío', '0')).amount).toBe('Tiene que ser mayor a 0.')
    expect(extraErrors(extra('Envío', '12,5')).amount).toBe('Monto inválido: va en pesos enteros.')
  })

  it('una fila vacía no es error, no suma ni se manda', () => {
    const rows = [extra('  ', ' '), extra(' Envío ', '1.500')]
    expect(hasExtraError(rows[0])).toBe(false)
    expect(extrasTotal(rows)).toBe(1500)
    expect(toExtraPayload(rows)).toEqual([{ concept: 'Envío', amount: 1500 }])
  })
})

describe('parseExtras', () => {
  it('borrador viejo, dato roto y uno válido', () => {
    expect(parseExtras(undefined)).toEqual([])
    expect(parseExtras('x')).toEqual([])
    expect(parseExtras([null, { id: 'a', concept: 'Envío', amount: 500 }, extra('Envío', '500')])).toEqual([extra('Envío', '500')])
  })
})

describe('pago de un adicional', () => {
  const paid: ExtraCost = { ...extra('Envío', '500'), pay: { method: 'debit', amount: '200' } }

  it('viaja dentro de su adicional, solo si tiene monto', () => {
    expect(toExtraPayload([paid])).toEqual([{ concept: 'Envío', amount: 500, payment: { method: 'debit', amount: 200 } }])
    expect(toExtraPayload([{ ...paid, pay: { method: 'debit', amount: '' } }])).toEqual([{ concept: 'Envío', amount: 500 }])
  })

  it('el borrador lo conserva; sin pago no agrega la clave', () => {
    expect(parseExtras([paid])).toEqual([paid])
    expect(parseExtras([extra('Envío', '500')])[0]).not.toHaveProperty('pay')
  })
})
