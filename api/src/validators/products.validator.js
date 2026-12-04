import { z } from 'zod';
import { PRICE_REGEX } from '../utils/money.js';

export { idParamSchema } from './catalog.validator.js';

const MAX_STOCK = 1_000_000;

function isValidPrice(value) {
  const str = typeof value === 'number' ? String(value) : String(value).trim();
  return PRICE_REGEX.test(str);
}

const priceSchema = z
  .union([z.string(), z.number()])
  .refine(isValidPrice, { message: 'price debe ser un decimal >= 0 con hasta 2 decimales' });

const valueIdsSchema = z.array(z.coerce.number().int().positive()).default([]);

export const variantInputSchema = z.object({
  valueIds: valueIdsSchema,
  price: priceSchema,
  initialStock: z.coerce.number().int().min(0).max(MAX_STOCK),
});

function checkNoEmptyValueIdsWhenMultiple(variants, ctx, basePath) {
  if (variants.length <= 1) return;
  variants.forEach((variant, index) => {
    if (variant.valueIds.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: [...basePath, index, 'valueIds'],
        message: 'valueIds no puede estar vacío cuando hay más de una variante',
      });
    }
  });
}

export const createProductSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    categoryId: z.coerce.number().int().positive(),
    variants: z.array(variantInputSchema).min(1).max(200),
  })
  .superRefine((data, ctx) => {
    checkNoEmptyValueIdsWhenMultiple(data.variants, ctx, ['variants']);
  });

export const editVariantUpdateSchema = z.object({
  id: z.coerce.number().int().positive(),
  price: priceSchema.optional(),
  code: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[A-Za-z0-9-]+$/)
    .optional(),
  active: z.boolean().optional(),
  stockAdjustment: z.coerce
    .number()
    .int()
    .refine((value) => value !== 0, { message: 'stockAdjustment debe ser distinto de 0' })
    .refine((value) => Math.abs(value) <= MAX_STOCK, {
      message: `stockAdjustment no puede superar ${MAX_STOCK} en valor absoluto`,
    })
    .optional(),
});

export const editVariantAddSchema = variantInputSchema;

export const updateProductSchema = z
  .object({
    reason: z.string().trim().min(3).max(255),
    name: z.string().trim().min(1).max(150).optional(),
    categoryId: z.coerce.number().int().positive().optional(),
    active: z.boolean().optional(),
    variants: z
      .object({
        update: z.array(editVariantUpdateSchema).optional(),
        add: z.array(editVariantAddSchema).optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasChange =
      data.name !== undefined ||
      data.categoryId !== undefined ||
      data.active !== undefined ||
      (data.variants?.update?.length ?? 0) > 0 ||
      (data.variants?.add?.length ?? 0) > 0;

    if (!hasChange) {
      ctx.addIssue({ code: 'custom', path: [], message: 'Debe venir al menos un cambio además de reason' });
    }

    if (data.variants?.update) {
      const ids = data.variants.update.map((item) => item.id);
      const seen = new Set();
      ids.forEach((id, index) => {
        if (seen.has(id)) {
          ctx.addIssue({ code: 'custom', path: ['variants', 'update', index, 'id'], message: 'id repetido' });
        }
        seen.add(id);
      });
    }

    if (data.variants?.add) {
      checkNoEmptyValueIdsWhenMultiple(data.variants.add, ctx, ['variants', 'add']);
    }
  });

export const productsQuerySchema = z.object({
  q: z.string().trim().min(1).max(150).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  active: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const codeParamSchema = z.object({
  code: z.string().trim().min(1).max(50),
});
