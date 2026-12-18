import { escapeLike } from './escapeLike.js';

const MAX_TOKENS = 6;

// "remera  negro" -> ["remera", "negro"]. Cada palabra tiene que coincidir con algo del producto.
export function tokenize(q) {
  return String(q ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_TOKENS);
}

const ESCAPE = "ESCAPE '\\\\'";

// "LIKE" por inicio de palabra: `col` empieza con el texto, o lo tiene después de un espacio.
// "remera m" no encuentra "Remera" por la "m" del medio, pero sí "Remera Mujer".
function wordStart(column, escaped, params) {
  params.push(`${escaped}%`, `% ${escaped}%`);
  return `(${column} LIKE ? ${ESCAPE} OR ${column} LIKE ? ${ESCAPE})`;
}

// Arma las condiciones de búsqueda por palabras, el mismo criterio para GET /products y GET /variants.
// Una palabra coincide si EMPIEZA una palabra del nombre del producto o del valor de un atributo,
// si es el prefijo del código de una variante, o si es el id del producto ("1448").
// El texto se compara sin mayúsculas ni tildes (lo da la collation de la base). % y _ se buscan tal cual.
//   productIdExpr: expresión SQL del id del producto, p. ej. "p.id"
//   nameExpr:      expresión SQL del nombre, p. ej. "p.name"
//   codeMatch:     fragmento SQL con un "?" (prefijo): "alguna variante (o ésta) tiene código que empieza con ?"
//   valueMatch(cond): fragmento SQL "algún valor de atributo cumple cond"; el valor se llama `qav.value`
// Devuelve { conditions, params }, con una condición por palabra. Orden de los parámetros por palabra:
// nombre (2), código (1), valor (2), id (si es un número).
export function wordConditions(q, { productIdExpr, nameExpr, codeMatch, valueMatch }) {
  const conditions = [];
  const params = [];

  for (const token of tokenize(q)) {
    const escaped = escapeLike(token);
    const parts = [wordStart(nameExpr, escaped, params)];
    parts.push(codeMatch);
    params.push(`${escaped}%`);
    parts.push(valueMatch(wordStart('qav.value', escaped, params)));
    if (/^\d{1,10}$/.test(token)) {
      parts.push(`${productIdExpr} = ?`);
      params.push(Number(token));
    }
    conditions.push(`(${parts.join(' OR ')})`);
  }

  return { conditions, params };
}

// Para ordenar: cuántas palabras de la búsqueda son EXACTAMENTE un valor de la variante ("m" = talle M).
// `exactValueMatch` lleva un "?" para el valor. Devuelve { expr, params } o null si no hay palabras.
export function exactValueScore(q, exactValueMatch) {
  const tokens = tokenize(q);
  if (tokens.length === 0) return null;
  return {
    expr: `(${tokens.map(() => `(CASE WHEN ${exactValueMatch} THEN 1 ELSE 0 END)`).join(' + ')})`,
    params: tokens,
  };
}
