import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env');

if (existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

// Vacía cuenta como no cargada.
const optionalText = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DB_HOST: z.string().min(1, 'DB_HOST es obligatorio'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().min(1, 'DB_USER es obligatorio'),
  DB_PASSWORD: z.string().min(1, 'DB_PASSWORD es obligatorio'),
  DB_NAME: z.string().min(1, 'DB_NAME es obligatorio'),
  DB_CONNECTION_LIMIT: z.coerce.number().int().positive().default(10),
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  CORS_ORIGINS: z.string().min(1, 'CORS_ORIGINS es obligatorio'),
  VAPID_PUBLIC_KEY: optionalText,
  VAPID_PRIVATE_KEY: optionalText,
  VAPID_SUBJECT: optionalText,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const faltantes = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Configuración de entorno inválida. Revisá las siguientes variables:\n${faltantes}`);
  process.exit(1);
}

const data = parsed.data;

export const env = Object.freeze({
  NODE_ENV: data.NODE_ENV,
  PORT: data.PORT,
  DB_HOST: data.DB_HOST,
  DB_PORT: data.DB_PORT,
  DB_USER: data.DB_USER,
  DB_PASSWORD: data.DB_PASSWORD,
  DB_NAME: data.DB_NAME,
  DB_CONNECTION_LIMIT: data.DB_CONNECTION_LIMIT,
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL: data.DB_ALLOW_PUBLIC_KEY_RETRIEVAL,
  JWT_SECRET: data.JWT_SECRET,
  JWT_EXPIRES_IN: data.JWT_EXPIRES_IN,
  CORS_ORIGINS: data.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  VAPID_PUBLIC_KEY: data.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: data.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: data.VAPID_SUBJECT,
});
