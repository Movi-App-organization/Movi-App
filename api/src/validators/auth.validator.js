import { z } from 'zod';

const normalizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export const loginSchema = z.object({
  email: z.preprocess(normalizeEmail, z.email()),
  password: z.string().min(8).max(128),
  businessSlug: z
    .string()
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'businessSlug solo puede contener minúsculas, números y guiones'),
});
