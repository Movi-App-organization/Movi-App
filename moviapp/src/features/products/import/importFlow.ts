import { ApiError } from '../../../lib/api'
import { getErrorMessage, NOT_CONFIRMED_MESSAGE } from '../../../lib/errorMessage'
import type { ImportError, ImportPreview, ImportResult, ImportRow, NewCategory } from '../../../types/import'

export const CHECK_ERROR_MESSAGE = 'No pudimos revisar el archivo. Intentá de nuevo'

/** Lo que se leyó del archivo y lo que el admin eligió sobre sus categorías nuevas. */
export type Selection = {
  allRows: ImportRow[]
  /** Las de la primera revisión (null hasta tenerla): las desmarcadas tienen que seguir a la vista. */
  categories: NewCategory[] | null
  /** Claves (categoryKey) de las desmarcadas. */
  unchecked: string[]
}

export const newSelection = (rows: ImportRow[]): Selection => ({ allRows: rows, categories: null, unchecked: [] })

export type PreviewState = {
  step: 'preview'
  selection: Selection
  /** Las filas que se van a mandar al confirmar. */
  rows: ImportRow[]
  preview: ImportPreview
  notice?: string
  recalculating?: boolean
}

export type ImportState =
  | { step: 'start'; error?: string }
  | { step: 'checking' }
  | { step: 'checkFailed'; selection: Selection; message: string }
  | PreviewState
  | { step: 'confirming'; selection: Selection; rows: ImportRow[]; preview: ImportPreview }
  | { step: 'unconfirmed'; message: string }
  | { step: 'done'; result: ImportResult }

/** Igual que la API: sin mayúsculas ni tildes. */
export const categoryKey = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/** Sin las filas de las categorías desmarcadas. Un producto con alguna fila en ellas sale entero. */
export function excludeCategories(rows: ImportRow[], unchecked: string[]): ImportRow[] {
  const out = new Set(unchecked)
  const inOut = (row: ImportRow) => out.has(categoryKey(row.categoria))
  const products = new Set(rows.filter((r) => inOut(r) && r.producto !== '').map((r) => categoryKey(r.producto)))
  return rows.filter((r) => !inOut(r) && !products.has(categoryKey(r.producto)))
}

const NOTHING: ImportPreview = {
  ok: true,
  errors: [],
  summary: { products: 0, variants: 0, units: 0, newCategories: [], newAttributes: [], newValues: [] },
}

export async function checkSelection(
  selection: Selection,
  check: (rows: ImportRow[]) => Promise<ImportPreview>,
): Promise<ImportState> {
  const rows = excludeCategories(selection.allRows, selection.unchecked)
  if (rows.length === 0) return { step: 'preview', selection, rows, preview: NOTHING }
  try {
    const preview = await check(rows)
    const categories = selection.categories ?? preview.summary.newCategories
    return { step: 'preview', selection: { ...selection, categories }, rows, preview }
  } catch (err) {
    // Es un POST, pero no guarda: red y timeout no pueden hablar de "se guardó".
    const message = getErrorMessage(err instanceof ApiError ? err : null, CHECK_ERROR_MESSAGE)
    return { step: 'checkFailed', selection, message }
  }
}

/** Solo aplica la respuesta del último pedido: las que llegan tarde se descartan. */
export function latestOnly(apply: (state: ImportState) => void) {
  let last = 0
  return {
    async run(pending: Promise<ImportState>) {
      const ticket = ++last
      const state = await pending
      if (ticket === last) apply(state)
    },
    cancel() {
      last += 1
    },
  }
}

export async function confirmRows(
  { selection, rows, preview }: { selection: Selection; rows: ImportRow[]; preview: ImportPreview },
  confirm: (rows: ImportRow[], createCategories: string[]) => Promise<ImportResult>,
  invalidate: () => void,
): Promise<ImportState> {
  const approved = (selection.categories ?? [])
    .map((c) => c.name)
    .filter((name) => !selection.unchecked.includes(categoryKey(name)))
  const back = { step: 'preview', selection, rows, preview } as const
  try {
    const result = await confirm(rows, approved)
    invalidate()
    return { step: 'done', result }
  } catch (err) {
    // Sin respuesta, o un 5xx (un proxy puede cortar después de guardar): no se sabe. Nunca se reintenta.
    if (!(err instanceof ApiError) || err.status >= 500) {
      invalidate()
      return { step: 'unconfirmed', message: NOT_CONFIRMED_MESSAGE }
    }
    if ((err.code === 'IMPORT_INVALID' || err.code === 'DUPLICATE') && Array.isArray(err.details)) {
      return { ...back, preview: { ...preview, ok: false, errors: err.details as ImportError[] } }
    }
    return { ...back, notice: getErrorMessage(err) }
  }
}

/** Contra el doble envío: el estado tarda un render en deshabilitar el botón; el ref, nada. */
export async function runOnce(lock: { current: boolean }, action: () => Promise<void>) {
  if (lock.current) return
  lock.current = true
  try {
    await action()
  } finally {
    lock.current = false
  }
}
