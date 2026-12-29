import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { ImportPreview } from '../../../types/import'
import { DoneView, PreviewView } from './ImportViews'

const summary = { products: 2, variants: 3, units: 8, newAttributes: ['Color'], newValues: [{ attribute: 'Talle', value: 'XL' }] }
const preview = (errors: number): ImportPreview => ({
  ok: errors === 0,
  summary,
  errors: Array.from({ length: errors }, (_, i) => ({ row: i + 2, field: 'precio', code: 'INVALID_AMOUNT', message: `mal ${i}` })),
})
const previewHtml = (errors: number, confirming = false) =>
  renderToStaticMarkup(
    createElement(PreviewView, { preview: preview(errors), confirming, onConfirm: vi.fn(), onPickOther: vi.fn() }),
  )
const confirmButton = (markup: string) => markup.match(/<button[^>]*>(?:(?!<\/button>).)*Crear 2 productos, 3 variantes, 8 unidades/s)?.[0] ?? ''

describe('PreviewView', () => {
  it('resume, resalta lo nuevo y el botón Confirmar lleva el resumen, habilitado', () => {
    const markup = previewHtml(0)
    expect(markup).toContain('Color')
    expect(markup).toContain('Talle: XL')
    expect(confirmButton(markup)).not.toBe('')
    expect(confirmButton(markup)).not.toContain('disabled=""')
  })

  it('con errores: los lista por fila y Confirmar queda deshabilitado', () => {
    const markup = previewHtml(1)
    expect(markup).toContain('Fila 2')
    expect(markup).toContain('mal 0')
    expect(confirmButton(markup)).toContain('disabled=""')
  })

  it('confirmando: deshabilitado', () => {
    expect(confirmButton(previewHtml(0, true).replace('Importando…', 'Crear 2 productos, 3 variantes, 8 unidades'))).toContain('disabled=""')
  })

  it('muestra los primeros 50 errores y el total', () => {
    const markup = previewHtml(53)
    expect(markup).toContain('mal 49')
    expect(markup).not.toContain('mal 50')
    expect(markup).toContain('y 3 más (53 errores en total)')
  })
})

describe('DoneView', () => {
  const html = (stockInRef: string | null) =>
    renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(DoneView, { result: { ok: true, summary, stockInRef }, onClose: vi.fn() })),
    )

  it('productos creados, referencia de la compra y enlace al historial', () => {
    const markup = html('C-0123')
    expect(markup).toContain('Se crearon 2 productos')
    expect(markup).toContain('C-0123')
    expect(markup).toContain('href="/movimientos/123"')
  })

  it('sin stock no hay compra', () => {
    const markup = html(null)
    expect(markup).toContain('no se registró una compra')
    expect(markup).not.toContain('href="/movimientos/')
  })
})
