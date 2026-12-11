// Escapa los comodines de LIKE para buscar el texto tal cual (usar con ESCAPE '\\').
export function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
