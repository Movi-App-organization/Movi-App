# Referencia de diseño · Ingreso y Egreso de stock (Frames 1.2)

Se suman a `docs/movi-design/`. Reemplazan las versiones anteriores de estos 4 archivos.
Es referencia visual: los datos de `renderVals()` son de ejemplo y no se usan.

| Archivo | Pantalla |
|---|---|
| d/Ingreso.html · m/Ingreso.html | Ingreso de productos (reposición y altas) |
| d/Egreso.html · m/Egreso.html | Egreso de stock (pérdida, rotura, uso interno, otro) |

Props de diseño para leer los estados: `empty` (sin datos), `open` (buscador con resultados),
`over` (egreso: cantidad mayor al stock), `done` (confirmado), `only` (muestra un solo componente).
