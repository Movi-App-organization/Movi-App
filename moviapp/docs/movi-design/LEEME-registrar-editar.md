# Referencia de diseño · Registrar y Editar producto (Frames 1.2)

Se suman a la carpeta `docs/movi-design/` que ya está en el repo. Reemplazan las versiones anteriores de esos archivos.
Igual que antes: es referencia visual. Los datos de `renderVals()` son de ejemplo y no se usan.

| Archivo | Pantalla |
|---|---|
| d/RegistrarProducto.html · m/RegistrarProducto.html | Alta de producto (asistente de 5 pasos) |
| d/EditarProducto.html · m/EditarProducto.html | Edición de producto (con motivo obligatorio) |
| d/Productos.html · m/Productos.html | Listado (versión actualizada, referencia) |

Props de diseño útiles para leer los estados: `empty` (formulario vacío / sin cambios), `step` (paso del asistente),
`done` (confirmado), `error` (motivo faltante), `only` (muestra un solo componente).
