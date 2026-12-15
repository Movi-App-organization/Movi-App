import type { CreateProductPayload } from '../types/product-form'

/* ---------- Texto y números ---------- */

/** Minúsculas y sin tildes, para comparar nombres. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

let counter = 0
/** Id estable para valores y atributos nuevos (funciona también sin contexto seguro). */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  counter += 1
  return `id-${Date.now().toString(36)}-${counter}`
}

/** 3 letras de la categoría, sin tildes y en mayúsculas. */
export function categoryPrefix(name: string): string {
  const letters = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase()
  return letters || 'GEN'
}

/** Acepta "$ 29.900", "29900", "1.234,50", "12,5". `null` si no es un número ≥ 0. */
export function parsePrice(text: string): number | null {
  const t = text.replace(/\$/g, '').replace(/\s/g, '')
  if (t === '') return null
  let normalized = t
  if (t.includes(',')) normalized = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) normalized = t.replace(/\./g, '')
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const n = Number(normalized)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** Entero ≥ 0. `null` si no lo es. */
export function parseQty(text: string): number | null {
  const t = text.trim()
  return /^\d+$/.test(t) ? Number(t) : null
}

/* ---------- Estado del asistente ---------- */

export type WizardValue = { id: string; label: string }
export type WizardAttribute = { id: string; name: string; values: WizardValue[] }

export type WizardState = {
  step: number
  name: string
  categoryId: string
  attributes: WizardAttribute[]
  /** Variantes desmarcadas (por defecto, todas marcadas). */
  excluded: Record<string, true>
  prices: Record<string, string>
  stocks: Record<string, string>
}

export const INITIAL_WIZARD: WizardState = {
  step: 1,
  name: '',
  categoryId: '',
  attributes: [],
  excluded: {},
  prices: {},
  stocks: {},
}

export const STEP_LABELS = ['Datos básicos', 'Atributos', 'Variantes', 'Precio y cantidad', 'Revisión'] as const

/* ---------- Variantes ---------- */

export type Combo = {
  /** Ids de los valores unidos: sobrevive a renombrar valores y atributos. */
  key: string
  label: string
  /** nombre del atributo → valor */
  values: Record<string, string>
  /** Segmentos del código de vista previa. */
  segments: string[]
}

export const SINGLE_KEY = '__single__'

function isColor(attrName: string) {
  return /^colou?r(es)?$/.test(normalizeText(attrName))
}

function segment(attrName: string, value: string): string {
  const clean = value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
  return isColor(attrName) ? clean.slice(0, 3) : clean
}

/** Producto cartesiano de los valores de cada atributo. Sin atributos: una "Variante única". */
export function buildCombos(attributes: WizardAttribute[]): Combo[] {
  const usable = attributes.filter((a) => a.values.length > 0)
  if (usable.length === 0) return [{ key: SINGLE_KEY, label: 'Variante única', values: {}, segments: [] }]
  let acc: Combo[] = [{ key: '', label: '', values: {}, segments: [] }]
  for (const a of usable) {
    const next: Combo[] = []
    for (const c of acc) {
      for (const v of a.values) {
        next.push({
          key: c.key ? `${c.key}|${v.id}` : v.id,
          label: c.label ? `${c.label} · ${v.label}` : v.label,
          values: { ...c.values, [a.name.trim()]: v.label },
          segments: [...c.segments, segment(a.name, v.label)],
        })
      }
    }
    acc = next
  }
  return acc
}

export function selectedCombos(state: WizardState): Combo[] {
  return buildCombos(state.attributes).filter((c) => !state.excluded[c.key])
}

/** Código de vista previa BASE-VALOR-COL. El número del código base lo asigna el servidor. */
export function previewCode(prefix: string, combo: Combo): string {
  return [`${prefix || 'BASE'}-###`, ...combo.segments].join('-')
}

/* ---------- Validación ---------- */

/** Clave de campo → mensaje. */
export type FieldErrors = Record<string, string>

/** `withStock` = false cuando el alta viene del Ingreso: ahí las unidades se registran con el ingreso. */
export function validateStep(state: WizardState, step: number, withStock = true): FieldErrors {
  const e: FieldErrors = {}
  if (step === 1) {
    const name = state.name.trim()
    if (!name) e.name = 'Escribí el nombre del producto.'
    else if (name.length > 150) e.name = 'Máximo 150 caracteres.'
    if (!state.categoryId) e.category = 'Elegí una categoría.'
  }
  if (step === 2) {
    const seen = new Set<string>()
    for (const a of state.attributes) {
      const n = normalizeText(a.name)
      if (!n) e[`attr-name:${a.id}`] = 'Escribí el nombre del atributo.'
      else if (seen.has(n)) e[`attr-name:${a.id}`] = 'Ya hay un atributo con ese nombre.'
      seen.add(n)
      if (a.values.length === 0) e[`attr-values:${a.id}`] = 'Agregá al menos un valor.'
    }
  }
  if (step === 3) {
    if (selectedCombos(state).length === 0) e.variants = 'Dejá al menos una variante marcada.'
  }
  if (step === 4) {
    for (const c of selectedCombos(state)) {
      const price = (state.prices[c.key] ?? '').trim()
      if (!price) e[`price:${c.key}`] = 'Ingresá el precio.'
      else if (parsePrice(price) === null) e[`price:${c.key}`] = 'Precio inválido.'
      if (!withStock) continue
      const stock = (state.stocks[c.key] ?? '').trim()
      if (!stock) e[`stock:${c.key}`] = 'Ingresá la cantidad.'
      else if (parseQty(stock) === null) e[`stock:${c.key}`] = 'Solo números enteros.'
    }
  }
  return e
}

/** Primer paso con errores, o null. */
export function firstInvalidStep(state: WizardState, withStock = true): number | null {
  for (let s = 1; s <= 4; s++) if (Object.keys(validateStep(state, s, withStock)).length > 0) return s
  return null
}

export function wizardHasData(state: WizardState): boolean {
  return (
    state.name.trim() !== '' ||
    state.categoryId !== '' ||
    state.attributes.length > 0 ||
    Object.values(state.prices).some((v) => v.trim() !== '') ||
    Object.values(state.stocks).some((v) => v.trim() !== '')
  )
}

export function buildCreatePayload(state: WizardState, withStock = true): CreateProductPayload {
  const attributes = state.attributes.map((a) => ({ name: a.name.trim(), values: a.values.map((v) => v.label) }))
  return {
    name: state.name.trim(),
    categoryId: state.categoryId,
    attributes,
    variants: selectedCombos(state).map((c) => ({
      values: c.values,
      price: parsePrice(state.prices[c.key] ?? '') ?? 0,
      stock: withStock ? (parseQty(state.stocks[c.key] ?? '') ?? 0) : 0,
    })),
  }
}
