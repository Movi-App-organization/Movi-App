import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { ImportPreview } from '../../../types/import'
import { DoneView, PreviewView } from './ImportViews'

const summary = { products: 2, variants: 3, units: 8, newCategories: [], newAttributes: ['Color'], newValues: [{ attribute: 'Talle', value: 'XL' }] }
const preview = (errors: number): ImportPreview => ({
  ok: errors === 0,
  summary,
  errors: Array.from({ length: errors }, (_, i) => ({ row: i + 2, field: 'precio', code: 'INVALID_AMOUNT', message: `mal ${i}` })),
})
const props = {
  categories: [],
  unchecked: [],
  recalculating: false,
  onToggle: vi.fn(),
  onToggleAll: vi.fn(),
  onConfirm: vi.fn(),
  onPickOther: vi.fn(),
  onCancel: vi.fn(),
}
const previewHtml = (errors: number, confirming = false) =>
  renderToStaticMarkup(
    createElement(PreviewView, { ...props, preview: preview(errors), confirming }),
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

describe('PreviewView con categorías nuevas', () => {
  const categories = [{ name: 'Camperas', products: 3 }, { name: 'Gorras', products: 1 }]
  const render = (extra: { unchecked?: string[]; recalculating?: boolean; products?: number; created?: number }) => {
    const { products = 3, created = 2 } = extra
    const data: ImportPreview = {
      ok: true,
      errors: [],
      summary: { products, variants: 6, units: 24, newCategories: categories.slice(0, created), newAttributes: [], newValues: [] },
    }
    return renderToStaticMarkup(
      createElement(PreviewView, {
        ...props,
        categories,
        unchecked: extra.unchecked ?? [],
        recalculating: extra.recalculating ?? false,
        preview: data,
        confirming: false,
      }),
    )
  }
  const boxes = (markup: string) => markup.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? []
  const checked = (markup: string) => boxes(markup).map((box) => box.includes('checked=""'))
  const button = (markup: string, text: string) => markup.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${text}`, 's'))?.[0] ?? ''

  it('una casilla general y una por categoría, marcadas, con su cantidad de productos', () => {
    const markup = render({})
    expect(checked(markup)).toEqual([true, true, true])
    expect(markup).toContain('3 productos')
    expect(markup).toContain('1 producto<')
    expect(button(markup, 'Crear 2 categorías, 3 productos, 6 variantes, 24 unidades')).not.toContain('disabled=""')
  })

  it('con una desmarcada, ni ella ni la general quedan marcadas', () => {
    const markup = render({ unchecked: ['camperas'], created: 1 })
    expect(checked(markup)).toEqual([false, false, true])
    expect(markup).toContain('Crear 1 categoría, 3 productos')
  })

  it('recalculando: no se puede confirmar, pero sí seguir marcando', () => {
    const markup = render({ recalculating: true })
    expect(button(markup, 'Recalculando')).toContain('disabled=""')
    expect(boxes(markup).some((box) => box.includes('disabled'))).toBe(false)
  })

  it('sin productos: botón deshabilitado con su texto', () => {
    const markup = render({ unchecked: ['camperas', 'gorras'], products: 0, created: 0 })
    expect(button(markup, 'No hay productos para crear')).toContain('disabled=""')
  })

  it('tiene Cancelar', () => {
    expect(button(render({}), 'Cancelar')).not.toBe('')
  })
})

describe('DoneView con categorías', () => {
  const html = (names: string[]) =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(DoneView, {
          result: { ok: true, stockInRef: null, summary: { ...summary, newCategories: names.map((name) => ({ name, products: 1 })) } },
          onClose: vi.fn(),
        }),
      ),
    )

  it('dice cuántas se crearon y que deshacer no las borra', () => {
    expect(html(['A', 'B'])).toContain('Se crearon 2 categorías')
    expect(html(['A'])).toContain('Se creó 1 categoría')
    expect(html(['A'])).toContain('no borra las categorías')
  })

  it('sin categorías nuevas no las menciona', () => {
    expect(html([])).not.toContain('categoría')
  })
})
