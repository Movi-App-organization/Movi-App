import { AppError } from './AppError.js';

// DECIMAL(12,2): hasta 10 enteros, hasta 2 decimales. Nunca redondea.
export const PRICE_REGEX = /^\d{1,10}(\.\d{1,2})?$/;

// Máximo que entra en DECIMAL(12,2), en centavos.
export const MAX_CENTS = 999_999_999_999;

export function isValidPrice(value) {
  return PRICE_REGEX.test(String(value).trim());
}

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
