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

// Arma las condiciones de búsqueda por palabras, el mismo criterio para GET /products y GET /variants.
// Una palabra coincide si está en: el nombre del producto, el código de una variante (por prefijo),
// el valor de un atributo, o es el id del producto ("1448"). % y _ se escapan: se buscan tal cual.
//   productIdExpr: expresión SQL del id del producto, p. ej. "p.id"
//   nameExpr:      expresión SQL del nombre, p. ej. "p.name"
//   codeMatch(like): fragmento SQL que dice "alguna variante (o ésta) tiene código que empieza con ?"
//   valueMatch:    fragmento SQL con un "?" para el LIKE de valores
// Devuelve { conditions, params }, con una condición por palabra.
export function wordConditions(q, { productIdExpr, nameExpr, codeMatch, valueMatch }) {
  const conditions = [];
  const params = [];

  for (const token of tokenize(q)) {
    const escaped = escapeLike(token);
    const parts = [`${nameExpr} LIKE ? ${ESCAPE}`, codeMatch, valueMatch];
    params.push(`%${escaped}%`, `${escaped}%`, `%${escaped}%`);
    if (/^\d{1,10}$/.test(token)) {
      parts.push(`${productIdExpr} = ?`);
      params.push(Number(token));
    }
    conditions.push(`(${parts.join(' OR ')})`);
  }

  return { conditions, params };
}
