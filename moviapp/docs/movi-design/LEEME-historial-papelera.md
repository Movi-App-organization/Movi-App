# Referencia de diseño · Historial, Detalle de movimiento y Papelera (Frames 1.2)

Se suman a `docs/movi-design/`. Reemplazan las versiones anteriores de estos 6 archivos.
Es solo referencia visual: los datos de `renderVals()` son de ejemplo y no se usan.

| Archivo | Pantalla |
|---|---|
| d/Historial.html · m/Historial.html | Historial de movimientos: buscador, chips por tipo, fecha, usuario y lista agrupada por día |
| d/Movimiento.html · m/Movimiento.html | Detalle de movimiento (todos los tipos): datos, cobros, registro, anular, registrar cobro y marcar entregada |
| d/Papelera.html · m/Papelera.html | Papelera: anulados, buscador, chips y recuperar (con control de stock) |

Props de diseño para leer los estados:
- Historial: `empty`, `buscar`, `sinRes`, `filtro` (Todos | Ventas | Devoluciones | Ingresos | Egresos | Productos | Pendientes | Anulados), `filtros` (hoja mobile), `only`.
- Movimiento: `type` (venta | venta-pendiente | devolucion | ingreso | egreso | edicion | alta), `role` (admin | vendedor),
  `voided`, `blocked` (venta con devolución), `modal` (anular | cobro | entrega), `error`, `only`.
- Papelera: `empty`, `buscar`, `confirm`, `error` (sin stock para recuperar), `done` (toast), `only`.
