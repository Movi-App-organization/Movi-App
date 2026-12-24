import { z } from 'zod';
import { createPaymentSchema } from './payments-validator.js';

export { idParamSchema, voidPaymentSchema } from './payments-validator.js';

const id = z.coerce.number().int().positive();

// Sin extraCostId, o con null, el pago es de la mercadería.
export const createPurchasePaymentSchema = createPaymentSchema.extend({
  extraCostId: z.number().int().positive().nullable().optional(),
});

export const purchasePaymentParamsSchema = z.object({ id, paymentId: id });
