import { buildCombos, INITIAL_WIZARD } from '../../../utils/product-form'
import type { WizardAttribute, WizardState } from '../../../utils/product-form'

export type WizardAction =
  | { type: 'goto'; step: number }
  | { type: 'setName'; name: string }
  | { type: 'setCategory'; categoryId: string }
  | { type: 'addAttribute'; id: string }
  | { type: 'renameAttribute'; id: string; name: string }
  | { type: 'removeAttribute'; id: string }
  | { type: 'addValue'; attrId: string; id: string; label: string }
  | { type: 'renameValue'; attrId: string; id: string; label: string }
  | { type: 'removeValue'; attrId: string; id: string }
  | { type: 'toggleCombo'; key: string }
  | { type: 'setPrice'; key: string; value: string }
  | { type: 'setStock'; key: string; value: string }
  | { type: 'applyAll'; price: string; stock: string }

/** Descarta precios/cantidades/exclusiones de variantes que ya no existen. */
function prune(s: WizardState): WizardState {
  const valid = new Set(buildCombos(s.attributes).map((c) => c.key))
  const keep = <T,>(m: Record<string, T>) =>
    Object.fromEntries(Object.entries(m).filter(([k]) => valid.has(k))) as Record<string, T>
  return { ...s, excluded: keep(s.excluded), prices: keep(s.prices), stocks: keep(s.stocks) }
}

const mapAttr = (s: WizardState, id: string, fn: (a: WizardAttribute) => WizardAttribute): WizardState => ({
  ...s,
  attributes: s.attributes.map((a) => (a.id === id ? fn(a) : a)),
})

export function wizardReducer(s: WizardState, a: WizardAction): WizardState {
  switch (a.type) {
    case 'goto':
      return { ...s, step: Math.min(5, Math.max(1, a.step)) }
    case 'setName':
      return { ...s, name: a.name }
    case 'setCategory':
      return { ...s, categoryId: a.categoryId }
    case 'addAttribute':
      return prune({ ...s, attributes: [...s.attributes, { id: a.id, name: '', values: [] }] })
    case 'renameAttribute':
      return mapAttr(s, a.id, (x) => ({ ...x, name: a.name }))
    case 'removeAttribute':
      return prune({ ...s, attributes: s.attributes.filter((x) => x.id !== a.id) })
    case 'addValue':
      return prune(mapAttr(s, a.attrId, (x) => ({ ...x, values: [...x.values, { id: a.id, label: a.label }] })))
    case 'renameValue':
      // La clave de variante usa el id del valor: renombrar conserva selección, precio y cantidad.
      return mapAttr(s, a.attrId, (x) => ({
        ...x,
        values: x.values.map((v) => (v.id === a.id ? { ...v, label: a.label } : v)),
      }))
    case 'removeValue':
      return prune(mapAttr(s, a.attrId, (x) => ({ ...x, values: x.values.filter((v) => v.id !== a.id) })))
    case 'toggleCombo': {
      const excluded = { ...s.excluded }
      if (excluded[a.key]) delete excluded[a.key]
      else excluded[a.key] = true
      return { ...s, excluded }
    }
    case 'setPrice':
      return { ...s, prices: { ...s.prices, [a.key]: a.value } }
    case 'setStock':
      return { ...s, stocks: { ...s.stocks, [a.key]: a.value } }
    case 'applyAll': {
      const prices = { ...s.prices }
      const stocks = { ...s.stocks }
      for (const c of buildCombos(s.attributes)) {
        if (s.excluded[c.key]) continue
        if (a.price.trim()) prices[c.key] = a.price
        if (a.stock.trim()) stocks[c.key] = a.stock
      }
      return { ...s, prices, stocks }
    }
  }
}

export { INITIAL_WIZARD }
