import { z } from 'zod'
import { fromError } from 'zod-validation-error'

const envSchema = z.object({
  VITE_API_URL: z.url({ message: 'VITE_API_URL debe ser una URL válida' }),
  VITE_BUSINESS_SLUG: z
    .string()
    .min(1, 'VITE_BUSINESS_SLUG es obligatorio')
    .regex(/^[a-z0-9-]+$/, 'VITE_BUSINESS_SLUG solo admite minúsculas, números y guiones'),
  VITE_BUSINESS_NAME: z.string().min(1, 'VITE_BUSINESS_NAME es obligatorio'),
  VITE_BUSINESS_LOGO: z.string().optional(),
  VITE_THEME: z.enum(['default', 'verda'], {
    message: "VITE_THEME debe ser 'default' o 'verda'",
  }),
})

export type Env = {
  apiUrl: string
  businessSlug: string
  businessName: string
  businessLogo?: string
  theme: 'default' | 'verda'
}

type EnvResult = { ok: true; env: Env } | { ok: false; message: string }

function loadEnv(): EnvResult {
  const parsed = envSchema.safeParse(import.meta.env)
  if (!parsed.success) {
    return { ok: false, message: fromError(parsed.error).toString() }
  }
  const data = parsed.data
  return {
    ok: true,
    env: {
      apiUrl: data.VITE_API_URL.replace(/\/+$/, ''),
      businessSlug: data.VITE_BUSINESS_SLUG,
      businessName: data.VITE_BUSINESS_NAME,
      businessLogo: data.VITE_BUSINESS_LOGO || undefined,
      theme: data.VITE_THEME,
    },
  }
}

export const envResult = loadEnv()
