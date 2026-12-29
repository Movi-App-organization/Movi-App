import { z } from 'zod';

export const MAX_IMPORT_ROWS = 1000;

// Acá solo se valida la forma del pedido. Las reglas de cada fila están en import-service, que devuelve
// { row, field, code, message } por cada problema en lugar de cortar en el primero.
const cell = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => String(value ?? '').trim());

export const importBodySchema = z.object({
  rows: z
    .array(
      z.object({
        row: z.number().int().positive(),
        producto: cell,
        categoria: cell,
        attributes: z.record(z.string(), cell).default({}),
        precio: cell,
        costo: cell,
        stock: cell,
      }),
    )
    .min(1),
  // Categorías que no existen y el admin aprobó crear. La vista previa no la mira.
  createCategories: z.array(cell).max(MAX_IMPORT_ROWS).default([]),
});

// Estricto a propósito: un `dryrun` o un `dryRun=1` mal escrito no puede terminar guardando.
export const importQuerySchema = z.strictObject({ dryRun: z.enum(['true', 'false']).optional() });
