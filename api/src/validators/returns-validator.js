import { z } from 'zod';
import { PAYMENT_METHODS, RETURN_RESOLUTION } from '../constants/enums.js';
import { checkUniqueVariantIds } from './movements-validator.js';
import { paymentSchema } from './payments-validator.js';

export { idParamSchema } from './catalog-validator.js';

const MAX_QTY = 1_000_000;

const returnItemSchema = z.object({
  variantId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(MAX_QTY),
  damaged: z.boolean(),
});

const exchangeItemSchema = z.object({
  variantId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(MAX_QTY),
});

const exchangeSchema = z
  .object({
    items: z.array(exchangeItemSchema).min(1).max(200),
    payments: z.array(paymentSchema).max(20).default([]),
    // Aplicar al reemplazo el descuento general de la venta original (misma proporción total / subtotal).
    applyOriginalDiscount: z.boolean().default(false),
  })
  .superRefine((data, ctx) => checkUniqueVariantIds(data.items, ctx));

export const createReturnSchema = z
  .object({
    reason: z.string().trim().min(3).max(255),
    items: z.array(returnItemSchema).min(1).max(200),
    resolution: z.enum(Object.values(RETURN_RESOLUTION)),
    refundMethod: z.enum(Object.values(PAYMENT_METHODS)).optional(),
    exchange: exchangeSchema.optional(),
  })
  .superRefine((data, ctx) => {
    // La unicidad es por el par (variantId, damaged): la misma variante puede venir dañada y sana.
    const seen = new Set();
    data.items.forEach((item, index) => {
      const key = `${item.variantId}:${item.damaged}`;
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['items', index], message: 'variantId y damaged repetidos' });
      }
      seen.add(key);
    });

    if (data.resolution === RETURN_RESOLUTION.EXCHANGE && !data.exchange) {
      ctx.addIssue({ code: 'custom', path: ['exchange'], message: 'exchange es obligatorio en un cambio' });
    }
    if (data.resolution === RETURN_RESOLUTION.REFUND && data.exchange) {
      ctx.addIssue({ code: 'custom', path: ['exchange'], message: 'exchange solo aplica a un cambio' });
    }
  });
