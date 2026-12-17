import { z } from 'zod';
import { wholePesosSchema } from '../utils/money.js';
import { PAYMENT_METHODS } from '../constants/enums.js';

export { idParamSchema } from './catalog-validator.js';

export const amountSchema = wholePesosSchema;

const method = z.enum(Object.values(PAYMENT_METHODS));

// Cobro inicial, dentro de POST /sales.
export const paymentSchema = z.object({
  method,
  amount: amountSchema.refine((value) => Number(value) > 0, { message: 'amount debe ser mayor a 0' }),
});

// Cobro posterior: que amount sea > 0 y <= saldo lo valida el service, que conoce el saldo.
export const createPaymentSchema = z.object({
  method,
  amount: amountSchema,
});

export const voidPaymentSchema = z.object({
  reason: z.string().trim().min(3).max(255),
});
