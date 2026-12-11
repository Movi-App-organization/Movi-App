import { z } from 'zod';
import { PRICE_REGEX } from '../utils/money.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';

export { idParamSchema } from './catalog-validator.js';

const MAX_QTY = 1_000_000;

function isValidPrice(value) {
  const str = typeof value === 'number' ? String(value) : String(value).trim();
  return PRICE_REGEX.test(str);
}

const unitCostSchema = z
  .union([z.string(), z.number()])
  .refine(isValidPrice, { message: 'unitCost debe ser un decimal >= 0 con hasta 2 decimales' });

export function checkUniqueVariantIds(items, ctx) {
  const seen = new Set();
  items.forEach((item, index) => {
    if (seen.has(item.variantId)) {
      ctx.addIssue({ code: 'custom', path: ['items', index, 'variantId'], message: 'variantId repetido' });
    }
    seen.add(item.variantId);
  });
}

const stockItemSchema = z.object({
  variantId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(MAX_QTY),
});

const stockInItemSchema = stockItemSchema.extend({
  unitCost: unitCostSchema.optional(),
});

export const stockInSchema = z
  .object({
    reason: z.string().trim().min(3).max(255).optional(),
    items: z.array(stockInItemSchema).min(1).max(200),
  })
  .superRefine((data, ctx) => checkUniqueVariantIds(data.items, ctx));

export const stockOutSchema = z
  .object({
    reason: z.string().trim().min(3).max(255),
    items: z.array(stockItemSchema).min(1).max(200),
  })
  .superRefine((data, ctx) => checkUniqueVariantIds(data.items, ctx));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Filtros que comparten el historial y la papelera.
export const movementFiltersShape = {
  type: z.enum(Object.values(MOVEMENT_TYPES)).optional(),
  from: z.string().regex(DATE_RE, 'from debe tener formato YYYY-MM-DD').optional(),
  to: z.string().regex(DATE_RE, 'to debe tener formato YYYY-MM-DD').optional(),
  userId: z.coerce.number().int().positive().optional(),
  variantId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
};

export function checkDateRange(data, ctx) {
  if (data.from && data.to && data.from > data.to) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'to no puede ser anterior a from' });
  }
}

export const movementsQuerySchema = z
  .object({
    ...movementFiltersShape,
    status: z.enum(['active', 'voided']).default('active'),
  })
  .superRefine(checkDateRange);
