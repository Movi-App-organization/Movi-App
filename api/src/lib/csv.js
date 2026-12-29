import { BUSINESS_UTC_OFFSET } from '../constants/enums.js';

// CSV para Excel en español: ";" como separador, BOM para que respete las tildes y "\r\n".
const BOM = '\uFEFF';

// Una celda de texto que empieza así Excel la ejecuta como fórmula (inyección de fórmulas).
const FORMULA_START = /^[=+\-@]/;

// Solo los textos se protegen: los números (también los negativos) salen como números.
function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);

  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(headers, rows) {
  return BOM + [headers, ...rows].map((row) => `${row.map(cell).join(';')}\r\n`).join('');
}

// La base guarda UTC; el negocio está fijo en UTC−3 (el mismo offset de los filtros from/to).
export function localDateTime(date) {
  if (!date) return '';
  const offsetHours = Number(BUSINESS_UTC_OFFSET.slice(0, 3));
  const local = new Date(new Date(date).getTime() + offsetHours * 3600 * 1000);
  return local.toISOString().slice(0, 16).replace('T', ' ');
}

export function sendCsv(res, { filename, csv }) {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
}
