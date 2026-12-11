import { z } from 'zod';

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const categoryBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export const attributePatchSchema = z.object({
  name: z.string().trim().min(1).max(50),
});

export const valueBodySchema = z.object({
  value: z.string().trim().min(1).max(50),
});

export const attributeCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(50),
    values: z.array(z.string().trim().min(1).max(50)).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.values) return;

    const seen = new Set();
    data.values.forEach((value, index) => {
      const key = value.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['values', index], message: 'Valor repetido' });
      }
      seen.add(key);
    });
  });
