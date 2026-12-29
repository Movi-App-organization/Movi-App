/** Contrato de POST /products/import: la API valida cada celda, así que van como texto. */
export type ImportRow = {
  /** Número de fila en la planilla (el encabezado es la 1). */
  row: number
  producto: string
  categoria: string
  attributes: Record<string, string>
  precio: string
  costo: string
  stock: string
}

export type ImportSummary = {
  products: number
  variants: number
  units: number
  newAttributes: string[]
  newValues: { attribute: string; value: string }[]
}

export type ImportError = { row: number; field: string; code: string; message: string }

export type ImportPreview = { ok: boolean; summary: ImportSummary; errors: ImportError[] }

export type ImportResult = { ok: boolean; summary: ImportSummary; stockInRef: string | null }
