# Referencia de diseño · Nueva venta y Devolución / cambio (Frames 1.2)

Se suman a `docs/movi-design/`. Reemplazan las versiones anteriores de estos 4 archivos.
Es solo referencia visual: los datos de `renderVals()` son de ejemplo y no se usan.

| Archivo | Pantalla |
|---|---|
| d/NuevaVenta.html · m/NuevaVenta.html | Nueva venta: buscador, pedido con descuentos, cliente y entrega, cobro con varios pagos, confirmación |
| d/Devolucion.html · m/Devolucion.html | Devolución o cambio: ventas recientes con buscador, ítems con estado, motivo, cambio o devolución, resumen |

Props de diseño para leer los estados:
- Nueva venta: `empty`, `open` (buscador con resultados), `aviso` (producto sin stock), `error` (cliente inválido),
  `later` (entrega pendiente), `pay` (total | parcial | ninguno | excede), `step` (mobile: pedido | cobro), `done`, `only`.
- Devolución: `empty` (sin venta elegida), `buscar` (lista filtrada), `error` (venta no saldada), `damaged` (ítem dañado),
  `otro` (motivo Otro sin detalle), `invalid`, `mode` (cambio | devolucion), `repl` (mayor | menor | caro | ninguno),
  `keepDisc` (aplicar descuento de la venta original), `done`, `only`.
