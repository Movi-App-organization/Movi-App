import { AppError } from './AppError.js';
import { MAX_CENTS, toCents, fromCents } from './money.js';

// El adicional por unidad se ajusta al múltiplo de $50 más cercano.
const STEP = 5000n;

// Se redondea una sola vez, sobre la suma de todos los adicionales. Un empate sube.
export function extraPerUnitCents(extraTotalCents, units) {
  const step = STEP * BigInt(units);
  return Number(((2n * BigInt(extraTotalCents) + step) / (2n * step)) * STEP);
}

// items: [{ quantity, unitPrice }], con unitPrice = costo de compra. extraCosts: [{ concept, amount }].
export function purchaseTotals(items, extraCosts) {
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const goods = items.reduce((sum, item) => sum + BigInt(toCents(item.unitPrice)) * BigInt(item.quantity), 0n);
  const extra = extraCosts.reduce((sum, cost) => sum + BigInt(toCents(cost.amount)), 0n);
  const perUnit = extraPerUnitCents(extra, units);

  const max = BigInt(MAX_CENTS);
  const tooLarge = goods + extra > max || items.some((item) => BigInt(toCents(item.unitPrice) + perUnit) > max);
  if (tooLarge) {
    throw AppError.badRequest('El total de la compra es demasiado grande', 'AMOUNT_TOO_LARGE');
  }

  return {
    goodsTotal: fromCents(Number(goods)),
    extraPerUnit: fromCents(perUnit),
    finalCosts: items.map((item) => fromCents(toCents(item.unitPrice) + perUnit)),
  };
}
