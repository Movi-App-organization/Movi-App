import { describe, expect, it, vi } from 'vitest'
import { MAX_FILE_BYTES, readImportFile } from './parseCsv'

const HEADER = 'producto;categoria;Talle;precio;costo;stock'
const file = (content: string | Uint8Array<ArrayBuffer>) => new Blob([content])
const rowsOf = async (content: string) => {
  const result = await readImportFile(file(content))
  if ('error' in result) throw new Error(result.error)
  return result.rows
}
const errorOf = async (content: string | Uint8Array<ArrayBuffer>) => {
  const result = await readImportFile(file(content))
  return 'error' in result ? result.error : null
}

describe('readImportFile', () => {
  it('arma las filas: BOM, comillas, ";" y saltos de línea dentro de una celda, y celdas vacías', async () => {
    const rows = await rowsOf(`\uFEFF${HEADER}\r\n"Remera ""Lisa""; negra\nXL";Remeras; S ;15000;8000;5\r\nGorra;Accesorios;;9000;4000;\r\n`)
    expect(rows).toEqual([
      { row: 2, producto: 'Remera "Lisa"; negra\nXL', categoria: 'Remeras', attributes: { Talle: 'S' }, precio: '15000', costo: '8000', stock: '5' },
      { row: 3, producto: 'Gorra', categoria: 'Accesorios', attributes: {}, precio: '9000', costo: '4000', stock: '' },
    ])
  })

  it('las filas en blanco se saltan y el número sigue siendo el de la planilla', async () => {
    const rows = await rowsOf(`${HEADER}\n\nA;R;S;1;1;1\n;;;;;\n   \nB;R;M;1;1;1\n\n`)
    expect(rows.map((r) => [r.row, r.producto])).toEqual([[3, 'A'], [6, 'B']])
  })

  it('las columnas fijas se comparan sin mayúsculas, tildes ni espacios; los atributos van como vienen', async () => {
    const rows = await rowsOf(' Producto ;CATEGORÍA;  Diseño ;Precio;COSTO;Stock\nA;R;Liso;1;1;1')
    expect(rows[0]).toMatchObject({ producto: 'A', categoria: 'R', attributes: { Diseño: 'Liso' } })
  })

  it.each([',', '\t'])('detecta el separador "%s"', async (sep) => {
    const rows = await rowsOf([HEADER.split(';'), ['A', 'R', 'S', '1', '1', '1']].map((l) => l.join(sep)).join('\n'))
    expect(rows[0]).toMatchObject({ producto: 'A', attributes: { Talle: 'S' } })
  })

  it('quita el apóstrofo de la exportación solo si le sigue =, +, - o @', async () => {
    const rows = await rowsOf(`producto;categoria;'=Atr;precio;costo;stock\n'=1+1;'+a;'-b;1;1;1\n'@c;'90s;O'Neil;1;1;1`)
    expect(rows[0]).toMatchObject({ producto: '=1+1', categoria: '+a', attributes: { '=Atr': '-b' } })
    expect(rows[1]).toMatchObject({ producto: '@c', categoria: "'90s", attributes: { '=Atr': "O'Neil" } })
  })

  it('las columnas vacías del final (Excel) se ignoran', async () => {
    const rows = await rowsOf(`${HEADER};;\nA;R;S;1;1;1;;`)
    expect(rows[0].attributes).toEqual({ Talle: 'S' })
  })

  it('más de 1 MB: avisa sin leer el archivo', async () => {
    const arrayBuffer = vi.fn()
    const result = await readImportFile({ size: MAX_FILE_BYTES + 1, arrayBuffer })
    expect(result).toEqual({ error: expect.stringContaining('1 MB') })
    expect(arrayBuffer).not.toHaveBeenCalled()
  })

  it.each([
    ['', 'vacío'],
    ['\n;;;\n', 'vacío'],
    [HEADER, 'no tiene productos'],
    ['nombre;precio\nA;1', 'Faltan las columnas: producto, categoria, costo, stock'],
    [`${HEADER};Precio\nA;R;S;1;1;1;2`, '"Precio" está repetida'],
    [`${HEADER};Talle\nA;R;S;1;1;1;M`, '"Talle" está repetida'],
    [`${HEADER}\nA;R;S;1;1;1;sobra`, 'La fila 2 tiene más columnas'],
    [`${HEADER}\nA;R;"S;1;1;1`, 'comilla'],
    [`${HEADER}\n${'A;R;S;1;1;1\n'.repeat(1001)}`, '1000 filas'],
  ])('archivo inválido %#', async (content, message) => {
    expect(await errorOf(content)).toContain(message)
  })

  it('un archivo que no es UTF-8 se rechaza', async () => {
    const latin1 = new Uint8Array([...`${HEADER}\nCami`].map((c) => c.charCodeAt(0)).concat(0xf3, 0x6e))
    expect(await errorOf(latin1)).toContain('CSV UTF-8')
  })
})
