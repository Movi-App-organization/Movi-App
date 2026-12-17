import { z } from 'zod';
import { AppError } from './AppError.js';

// DECIMAL(12,2): hasta 10 enteros, hasta 2 decimales. Nunca redondea.
export const PRICE_REGEX = /^\d{1,10}(\.\d{1,2})?$/;

// Máximo que entra en DECIMAL(12,2), en centavos.
export const MAX_CENTS = 999_999_999_999;

export function isValidPrice(value) {
  return PRICE_REGEX.test(String(value).trim());
}

// La app trabaja en pesos enteros. La base guarda DECIMAL(12,2), pero de entrada solo se aceptan
// `100`, `"100"` y `"100.00"` (o `"100.0"`): cualquier centavo distinto de cero se rechaza.
const WHOLE_PESOS_REGEX = /^\d{1,10}(\.0{1,2})?$/;
const MAX_WHOLE_PESOS = 9_999_999_999;

export function isWholePesos(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= MAX_WHOLE_PESOS;
  }
  return typeof value === 'string' && WHOLE_PESOS_REGEX.test(value.trim());
}

function wholePesosMessage(value) {
  const shown = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(shown) && !/^\d+(\.0+)?$/.test(shown)) {
    return `El monto tiene que ser en pesos enteros, sin centavos (recibimos ${shown})`;
  }
  return `El monto tiene que ser un número entero de pesos, de 0 a ${MAX_WHOLE_PESOS} (recibimos ${shown})`;
}

// Precios, descuentos, cobros y costos de ingreso. Devuelve el valor tal cual: los services lo
// normalizan con toCents/normalizePrice.
export const wholePesosSchema = z.union([z.string(), z.number()]).superRefine((value, ctx) => {
  if (!isWholePesos(value)) {
    ctx.addIssue({ code: 'custom', message: wholePesosMessage(value) });
  }
});

export function normalizePrice(value) {
  const str = typeof value === 'number' ? String(value) : String(value).trim();

  if (!PRICE_REGEX.test(str)) {
    throw AppError.badRequest(
      'price inválido: debe ser un decimal >= 0 con hasta 2 decimales',
      'INVALID_PRICE',
    );
  }

  const [whole, frac = ''] = str.split('.');
  return `${whole}.${frac.padEnd(2, '0')}`;
}

// Las cuentas con montos se hacen en centavos enteros, nunca con float.
export function toCents(value) {
  const [whole, frac] = normalizePrice(value).split('.');
  return Number(whole) * 100 + Number(frac);
}

export function fromCents(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error(`fromCents: se esperaba un entero >= 0 (llegó ${cents})`);
  }
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}
