import { z } from 'zod';
import { movementFiltersShape, checkDateRange } from './movements.validator.js';

export { idParamSchema } from './catalog.validator.js';

const reasonSchema = z.string().trim().min(3).max(255);

export const voidSchema = z.object({
  reason: reasonSchema,
});

// El body entero es opcional al recuperar.
export const restoreSchema = z
  .object({
    reason: reasonSchema.optional(),
  })
  .default({});

// Los mismos filtros que el historial; el status lo fija la papelera.
export const trashQuerySchema = z.object(movementFiltersShape).superRefine(checkDateRange);
