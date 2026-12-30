import { z } from 'zod';
import { wholePesosSchema } from '../utils/money.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';

import { paymentSchema } from './payments-validator.js';

export { idParamSchema } from './catalog-validator.js';

const MAX_QTY = 1_000_000;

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
  unitCost: wholePesosSchema,
  // Precio de venta nuevo. Si no llega, el precio no cambia.
  price: wholePesosSchema.optional(),
});

const extraCostSchema = z.object({
  concept: z.string().trim().min(1).max(100),
  amount: wholePesosSchema.refine((value) => Number(value) > 0, { message: 'El monto tiene que ser mayor a 0' }),
  payment: paymentSchema.optional(),
});

export const stockInSchema = z
  .object({
    reason: z.string().trim().min(3).max(255).optional(),
    items: z.array(stockInItemSchema).min(1).max(200),
    extraCosts: z.array(extraCostSchema).max(20).optional(),
    supplierName: z.string().trim().min(1).max(100).optional(),
    // Pago inicial de la mercadería. El de cada adicional va dentro del adicional.
    payment: paymentSchema.optional(),
  })
  .superRefine((data, ctx) => checkUniqueVariantIds(data.items, ctx));

export const stockOutSchema = z
  .object({
    reason: z.string().trim().min(3).max(255),
    items: z.array(stockItemSchema).min(1).max(200),
  })
  .superRefine((data, ctx) => checkUniqueVariantIds(data.items, ctx));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Una fecha de calendario real: 2026-02-31 o 2026-13-45 no existen (Date las corre al mes siguiente).
export function isRealDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const dateParam = (name) =>
  z
    .string()
    .regex(DATE_RE, `${name} tiene que tener formato AAAA-MM-DD`)
    .refine(isRealDate, { message: `${name} no es una fecha válida` })
    .optional();

// Filtros que comparten el historial y la papelera.
export const movementFiltersShape = {
  // `product` = alta y edición de producto; `pending` = venta activa sin cobrar completo o sin entregar;
  // `purchase_unpaid` = compra activa con mercadería o algún adicional sin pagar (solo admin).
  type: z.enum([...Object.values(MOVEMENT_TYPES), 'product', 'pending', 'purchase_unpaid']).optional(),
  from: dateParam('from'),
  to: dateParam('to'),
  userId: z.coerce.number().int().positive().optional(),
  variantId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
};

export function checkDateRange(data, ctx) {
  if (data.from && data.to && data.from > data.to) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'to no puede ser anterior a from' });
  }
}

// Los filtros de las listas de Inicio se activan con "1". No van en la papelera.
const flag = z.enum(['1']).optional();

export const movementsQuerySchema = z
  .object({
    ...movementFiltersShape,
    status: z.enum(['active', 'voided', 'all']).default('active'),
    // Ventas cobradas y devoluciones reintegradas en el período, por fecha de cobro (solo admin).
    collected: flag,
    // Compras pagadas en el período, por fecha de pago (solo admin).
    purchasePaid: flag,
    // Sin las ventas de reemplazo de un cambio, como salesTotal de Inicio.
    excludeExchange: flag,
  })
  .superRefine(checkDateRange)
  .superRefine((data, ctx) => {
    if (data.collected && data.purchasePaid) {
      ctx.addIssue({ code: 'custom', path: ['purchasePaid'], message: 'No se puede combinar con collected' });
    }
  });
