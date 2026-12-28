import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, localDateTime } from '../src/lib/csv.js';

const BOM = '\uFEFF';

describe('csv', () => {
  it('BOM, separador ";" y saltos \\r\\n', () => {
    assert.equal(toCsv(['a', 'b'], [['1', '2']]), `${BOM}a;b\r\n1;2\r\n`);
  });

  it('comillas, ";" y saltos de línea dentro de una celda', () => {
    const csv = toCsv(['a', 'b', 'c'], [['di "hola"', 'uno; dos', 'línea 1\nlínea 2']]);
    assert.equal(csv, `${BOM}a;b;c\r\n"di ""hola""";"uno; dos";"línea 1\nlínea 2"\r\n`);
  });

  it('texto que empieza como fórmula lleva \' delante, también en los encabezados', () => {
    const csv = toCsv(['=x'], [['=1+1'], ['+54 9'], ['-nota'], ['@cmd'], ['a=b']]);
    assert.equal(csv, `${BOM}'=x\r\n'=1+1\r\n'+54 9\r\n'-nota\r\n'@cmd\r\na=b\r\n`);
  });

  it('los números salen tal cual (también negativos) y lo vacío queda vacío', () => {
    assert.equal(toCsv(['a', 'b', 'c', 'd'], [[-5000, 0, null, undefined]]), `${BOM}a;b;c;d\r\n-5000;0;;\r\n`);
  });

  it('fechas en hora de Mendoza, también cruzando la medianoche', () => {
    assert.equal(localDateTime(new Date('2026-03-10T02:59:59Z')), '2026-03-09 23:59');
    assert.equal(localDateTime(new Date('2026-03-10T03:00:00Z')), '2026-03-10 00:00');
    assert.equal(localDateTime(null), '');
  });
});
