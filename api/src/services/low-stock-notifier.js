import { transactionState } from '../config/db.js';
import * as pushRepository from '../repositories/push-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as businessesRepository from '../repositories/businesses-repository.js';
import { lowStockMessage } from '../utils/push-messages.js';
import { pushEnabled, sendToAdmins } from './push-sender.js';

// Junta el neto por variante de toda la transacción: el primer `before` y el último `after`.
// Fuera de withTransaction no hace nada.
export function trackStockChange(conn, businessId, variantId, before, after) {
  if (!pushEnabled) return;
  const changes = transactionState(conn, 'low-stock', () => new Map(), (map) => notifyLowStock(businessId, map));
  if (!changes) return;
  changes.set(variantId, { before: changes.get(variantId)?.before ?? before, after });
}

// Solo cuando el stock baja, y solo al cruzar: antes por encima del umbral y ahora no. Con umbral 0
// esa condición es "antes > 0, ahora 0". El umbral y lo activo se leen acá, después del commit.
async function notifyLowStock(businessId, changes) {
  const lowered = [...changes].filter(([, { before, after }]) => after < before).map(([variantId]) => variantId);
  if (lowered.length === 0) return;

  const rows = await pushRepository.findStockThresholds(businessId, lowered);
  const crossed = rows.filter(({ id, threshold }) => {
    const { before, after } = changes.get(id);
    return before > threshold && after <= threshold;
  });
  if (crossed.length === 0) return;

  const names = await variantsRepository.findDisplayNames(crossed.map(({ id }) => id), businessId);
  const business = await businessesRepository.findById(businessId);
  for (const { id, threshold } of crossed) {
    const message = lowStockMessage(business.name, names.get(id), changes.get(id).after, threshold);
    await sendToAdmins(businessId, message);
  }
}
