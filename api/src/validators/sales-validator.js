import { z } from 'zod';
import { AppError } from '../utils/AppError.js';
import { PAYMENT_STATUS, DELIVERY_STATUS } from '../constants/enums.js';
import { movementFiltersShape, checkDateRange } from './movements-validator.js';
import { amountSchema, paymentSchema } from './payments-validator.js';

export { idParamSchema } from './catalog-validator.js';

const MAX_QTY = 1_000_000;
const CUSTOMER_FIELDS = ['customerName', 'customerPhone'];

const saleItemSchema = z.object({
  variantId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(MAX_QTY),
  discount: amountSchema.optional(),
  // Por encargo: no descuenta stock hasta que se entrega.
  isBackorder: z.boolean().default(false),
});

// Una variante puede ir dos veces solo si una fila es normal y la otra por encargo.
function checkUniqueLines(items, ctx) {
  const seen = new Set();
  items.forEach(({ variantId, isBackorder }, index) => {
    const key = `${variantId}-${isBackorder}`;
    if (seen.has(key)) {
      ctx.addIssue({ code: 'custom', path: ['items', index, 'variantId'], message: 'variantId repetido' });
    }
    seen.add(key);
  });
}

export const createSaleSchema = z
  .object({
    items: z.array(saleItemSchema).min(1).max(200),
    discount: amountSchema.optional(),
    // Total que vio la persona en pantalla; si no coincide con el calculado, 409 TOTAL_CHANGED.
    expectedTotal: amountSchema.optional(),
    payments: z.array(paymentSchema).max(20).default([]),
    delivered: z.boolean().default(true),
    customerName: z.string().trim().min(1).max(100),
    customerPhone: z
      .string()
      .trim()
      .min(6)
      .max(30)
      .regex(/^[0-9 +-]+$/, 'customerPhone solo admite dígitos, espacios, + y -'),
    notes: z.string().trim().max(255).optional(),
  })
  .superRefine((data, ctx) => checkUniqueLines(data.items, ctx));

// Productos que se entregan (id de cada fila de la venta). Sin itemIds se entrega todo lo pendiente.
export const deliverSaleSchema = z
  .object({ itemIds: z.array(z.number().int().positive()).min(1).max(400).optional() })
  .default({});

const isBlank = (value) => value === undefined || value === null || (typeof value === 'string' && !value.trim());

// Un nombre o teléfono ausente (o vacío) tiene su propio código, para que la PWA lo distinga.
export function mapSaleError(issues, req) {
  const missing = CUSTOMER_FIELDS.filter((field) => isBlank(req.body?.[field]));
  if (missing.length === 0) return undefined;

  return AppError.badRequest(
    'Cargá el nombre y el teléfono del cliente',
    'CUSTOMER_DATA_REQUIRED',
    missing.map((path) => ({ path, message: 'Es obligatorio' })),
  );
}

export const salesQuerySchema = z
  .object({
    paymentStatus: z.enum(Object.values(PAYMENT_STATUS)).optional(),
    deliveryStatus: z.enum(Object.values(DELIVERY_STATUS)).optional(),
    from: movementFiltersShape.from,
    to: movementFiltersShape.to,
    q: z.string().trim().min(1).max(100).optional(),
    status: z.enum(['active', 'voided']).default('active'),
    page: movementFiltersShape.page,
    limit: movementFiltersShape.limit,
  })
  .superRefine(checkDateRange);
