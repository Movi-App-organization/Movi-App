import { z } from 'zod';

const endpoint = z
  .url({ protocol: /^https$/, message: 'endpoint tiene que ser una URL https' })
  .max(2000, 'endpoint es demasiado largo');

const key = (name) =>
  z
    .string()
    .max(255, `${name} es demasiado largo`)
    .regex(/^[A-Za-z0-9_+/-]+={0,2}$/, `${name} no es una clave válida`);

export const subscribeBodySchema = z.strictObject({
  endpoint,
  // El navegador la incluye en PushSubscription.toJSON(). Se acepta y no se guarda.
  expirationTime: z.number().nullable().optional(),
  keys: z.strictObject({ p256dh: key('p256dh'), auth: key('auth') }),
});

export const unsubscribeBodySchema = z.strictObject({ endpoint });
