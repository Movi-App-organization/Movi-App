import { z } from 'zod';
import { wholePesosSchema } from '../utils/money.js';

export { idParamSchema } from './catalog-validator.js';

const MAX_STOCK = 1_000_000;

const priceSchema = wholePesosSchema;

const valueIdsSchema = z.array(z.coerce.number().int().positive());

const nameSchema = z.string().trim().min(1).max(50);

// Clave para comparar nombres y valores sin distinguir mayúsculas ni tildes ("Rojo" = "rojó").
export function nameKey(text) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

// Una variante se arma de dos maneras, que no se pueden mezclar:
//  - por nombres: values { Talle: "S" } (junto con `attributes` a nivel del producto)
//  - por ids: valueIds [4543] (formato original)
export const variantInputSchema = z.object({
  valueIds: valueIdsSchema.optional(),
  values: z.record(nameSchema, nameSchema).optional(),
  price: priceSchema,
  cost: priceSchema,
  // El producto nace sin stock: se carga con un ingreso.
  initialStock: z.never({ error: 'El stock se carga con una compra de productos' }).optional(),
});

function checkNoEmptyValueIdsWhenMultiple(variants, ctx, basePath) {
  if (variants.length <= 1) return;
  variants.forEach((variant, index) => {
    if ((variant.valueIds ?? []).length === 0 && variant.values === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: [...basePath, index, 'valueIds'],
        message: 'valueIds no puede estar vacío cuando hay más de una variante',
      });
    }
  });
}

const attributeInputSchema = z.object({
  name: nameSchema,
  values: z.array(nameSchema).min(1).max(200),
});

function checkNamedVariants(data, ctx) {
  const issue = (path, message) => ctx.addIssue({ code: 'custom', path, message });
  const attributes = data.attributes ?? [];

  const byKey = new Map();
  attributes.forEach((attribute, i) => {
    const key = nameKey(attribute.name);
    if (byKey.has(key)) {
      issue(['attributes', i, 'name'], `El atributo "${attribute.name}" está repetido`);
      return;
    }
    const values = new Set();
    attribute.values.forEach((value, j) => {
      const valueKey = nameKey(value);
      if (values.has(valueKey)) issue(['attributes', i, 'values', j], `El valor "${value}" está repetido en ${attribute.name}`);
      values.add(valueKey);
    });
    byKey.set(key, { attribute, values });
  });

  data.variants.forEach((variant, index) => {
    const given = Object.entries(variant.values ?? {});
    const path = ['variants', index, 'values'];
    const givenKeys = new Set();

    for (const [attrName, value] of given) {
      const key = nameKey(attrName);
      if (givenKeys.has(key)) issue(path, `La variante repite el atributo "${attrName}"`);
      givenKeys.add(key);
      const declared = byKey.get(key);
      if (!declared) {
        issue(path, `El atributo "${attrName}" no está declarado en attributes`);
      } else if (!declared.values.has(nameKey(value))) {
        issue(path, `El valor "${value}" no está declarado para ${declared.attribute.name}`);
      }
    }
    for (const [key, { attribute }] of byKey) {
      if (!givenKeys.has(key)) issue(path, `Falta el valor de ${attribute.name}`);
    }
  });

  if (attributes.length === 0 && data.variants.length > 1) {
    issue(['variants'], 'Sin atributos, el producto tiene una sola variante');
  }
}

export const createProductSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    categoryId: z.coerce.number().int().positive(),
    attributes: z.array(attributeInputSchema).max(10).optional(),
    variants: z.array(variantInputSchema).min(1).max(200),
  })
  .superRefine((data, ctx) => {
    const byIds = data.variants.some((v) => v.valueIds !== undefined);
    const byNames = data.attributes !== undefined || data.variants.some((v) => v.values !== undefined);

    if (byIds && byNames) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: 'No se pueden mezclar valueIds con attributes y values en el mismo pedido',
      });
      return;
    }

    if (byNames) {
      checkNamedVariants(data, ctx);
    } else {
      checkNoEmptyValueIdsWhenMultiple(data.variants, ctx, ['variants']);
    }
  });

export const editVariantUpdateSchema = z.object({
  id: z.coerce.number().int().positive(),
  price: priceSchema.optional(),
  cost: priceSchema.optional(),
  // Los códigos los genera la API y no se editan.
  code: z.never({ error: 'El código de la variante no se puede editar' }).optional(),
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

// Al editar solo se agregan variantes por ids (el alta por nombres es del alta de producto).
export const editVariantAddSchema = variantInputSchema.superRefine((variant, ctx) => {
  if (variant.values !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['values'], message: 'Al editar, las variantes nuevas van con valueIds' });
  }
});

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
  stock: z.enum(['out', 'low']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const codeParamSchema = z.object({
  code: z.string().trim().min(1).max(50),
});

export const variantsSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(150),
  limit: z.coerce.number().int().positive().max(50).default(20),
});
