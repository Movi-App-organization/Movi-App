import { AppError } from './AppError.js';

// DECIMAL(12,2): hasta 10 enteros, hasta 2 decimales. Nunca redondea.
export const PRICE_REGEX = /^\d{1,10}(\.\d{1,2})?$/;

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
