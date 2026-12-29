import Papa from 'papaparse'
import type { ImportRow } from '../../../types/import'

export const MAX_FILE_BYTES = 1024 * 1024
export const MAX_ROWS = 1000

const FIXED = ['producto', 'categoria', 'precio', 'costo', 'stock'] as const
type Fixed = (typeof FIXED)[number]

export type ReadResult = { rows: ImportRow[] } | { error: string }

const headerKey = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** La exportación antepone ' a los textos que Excel tomaría como fórmula; acá se saca. */
const clean = (cell: string) => cell.trim().replace(/^'(?=[=+\-@])/, '')

/** El separador sale de las primeras filas con datos; si no se puede saber, ";". */
function detectDelimiter(text: string): string {
  const sample = Papa.parse<string[]>(text, {
    preview: 20,
    skipEmptyLines: 'greedy',
    delimitersToGuess: [';', ',', '\t'],
  })
  return sample.errors.some((e) => e.code === 'UndetectableDelimiter') ? ';' : sample.meta.delimiter
}

/**
 * Lee el CSV en el navegador y arma el body de la importación. Acá solo se controla lo que impide armar
 * el pedido; las reglas de cada fila las aplica la API.
 */
export async function readImportFile(file: Pick<Blob, 'size' | 'arrayBuffer'>): Promise<ReadResult> {
  if (file.size > MAX_FILE_BYTES) return { error: 'El archivo supera 1 MB. Dividilo en partes más chicas.' }

  let text: string
  try {
    // fatal: un archivo en otra codificación falla en lugar de perder las tildes en silencio.
    text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    return { error: 'No pudimos leer el archivo. En Excel, guardalo como "CSV UTF-8".' }
  }

  // Sin saltar líneas: el índice de cada registro es el número de fila de la planilla.
  const parsed = Papa.parse<string[]>(text, { delimiter: detectDelimiter(text), skipEmptyLines: false })
  const broken = parsed.errors.find((e) => e.type === 'Quotes')
  if (broken) return { error: 'El archivo tiene una comilla sin cerrar o mal escrita. Revisalo y volvé a elegirlo.' }

  const lines = parsed.data
    .map((cells, index) => ({ row: index + 1, cells: cells.map(clean) }))
    .filter((line) => line.cells.some((cell) => cell !== ''))
  const [header, ...body] = lines
  if (!header) return { error: 'El archivo está vacío.' }

  const fixed = new Map<Fixed, number>()
  const attributes: { name: string; index: number }[] = []
  const names = new Set<string>()
  for (const [index, name] of header.cells.entries()) {
    const key = headerKey(name)
    const column = FIXED.find((f) => f === key)
    // Excel suele dejar columnas vacías al final.
    if (name === '' && body.every((line) => (line.cells[index] ?? '') === '')) continue
    const unique = column ?? name
    if (names.has(unique)) return { error: `La columna "${name}" está repetida.` }
    names.add(unique)
    if (column) fixed.set(column, index)
    else attributes.push({ name, index })
  }

  const missing = FIXED.filter((column) => !fixed.has(column))
  if (missing.length > 0) return { error: `Faltan las columnas: ${missing.join(', ')}. Usá la plantilla.` }
  if (body.length === 0) return { error: 'El archivo no tiene productos, solo los encabezados.' }
  if (body.length > MAX_ROWS) {
    return { error: `El archivo tiene ${body.length} filas y el máximo son ${MAX_ROWS} filas por importación.` }
  }

  const extra = body.find((line) => line.cells.slice(header.cells.length).some((cell) => cell !== ''))
  if (extra) return { error: `La fila ${extra.row} tiene más columnas que el encabezado.` }

  return {
    rows: body.map(({ row, cells }) => {
      const cell = (column: Fixed) => cells[fixed.get(column)!] ?? ''
      return {
        row,
        producto: cell('producto'),
        categoria: cell('categoria'),
        attributes: Object.fromEntries(
          attributes.map(({ name, index }) => [name, cells[index] ?? '']).filter(([, value]) => value !== ''),
        ),
        precio: cell('precio'),
        costo: cell('costo'),
        stock: cell('stock'),
      }
    }),
  }
}
