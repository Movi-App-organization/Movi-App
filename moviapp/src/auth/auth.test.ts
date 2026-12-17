import { describe, expect, it } from 'vitest'
import { memoryStorage } from '../test/memoryStorage'
import { clearAllDrafts, draftKey, forgetUser, rememberUser } from './drafts'
import { createTokenStore } from './tokenStore'

describe('tokenStore', () => {
  it('guarda, lee y borra', () => {
    const s = memoryStorage()
    const t = createTokenStore('k', () => s)
    expect(t.get()).toBeNull()
    t.set('abc')
    expect(t.get()).toBe('abc')
    t.clear()
    expect(t.get()).toBeNull()
  })
  it('sin storage no rompe', () => {
    const t = createTokenStore('k', () => null)
    t.set('x')
    expect(t.get()).toBeNull()
    t.clear()
  })
})

describe('borradores por usuario', () => {
  const seed = () => {
    const s = memoryStorage()
    s.setItem(draftKey(1, 'venta'), '{"a":1}')
    s.setItem(draftKey(2, 'venta'), '{"b":2}')
    s.setItem('otra-cosa', 'x')
    return s
  }
  it('mismo usuario recupera su borrador y no el de otros', () => {
    const s = seed()
    rememberUser(1, s)
    expect(s.getItem(draftKey(1, 'venta'))).toBe('{"a":1}')
    expect(s.getItem(draftKey(2, 'venta'))).toBeNull()
    // Reingreso del mismo usuario (sesión vencida): sigue ahí.
    rememberUser(1, s)
    expect(s.getItem(draftKey(1, 'venta'))).toBe('{"a":1}')
  })
  it('otro usuario borra los del anterior', () => {
    const s = memoryStorage()
    rememberUser(1, s)
    s.setItem(draftKey(1, 'venta'), 'x')
    rememberUser(2, s)
    expect(s.getItem(draftKey(1, 'venta'))).toBeNull()
  })
  it('logout manual borra todo y olvida al usuario', () => {
    const s = memoryStorage()
    rememberUser(1, s)
    s.setItem(draftKey(1, 'egreso'), 'x')
    forgetUser(s)
    expect(s.getItem(draftKey(1, 'egreso'))).toBeNull()
    s.setItem(draftKey(1, 'egreso'), 'y')
    rememberUser(1, s) // ya no hay "último usuario": se purga lo ajeno, no se rompe
    expect(s.getItem('otra-cosa')).toBeNull()
  })
  it('clearAllDrafts no toca claves ajenas', () => {
    const s = seed()
    clearAllDrafts(s)
    expect(s.getItem('otra-cosa')).toBe('x')
    expect(s.getItem(draftKey(1, 'venta'))).toBeNull()
  })
})
