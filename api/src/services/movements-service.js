import { AppError } from '../utils/AppError.js';
import { normalizePrice } from '../utils/money.js';
import { MOVEMENT_TYPES, BUSINESS_UTC_OFFSET } from '../constants/enums.js';
import { withTransaction, pool } from '../config/db.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as stockService from './stock-service.js';
import { movementRef } from '../utils/refs.js';

function invalidReference(message, details) {
  return new AppError(message, 422, 'INVALID_REFERENCE', details);
}

async function loadVariantsForItems(businessId, items, conn) {
  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const rows = await variantsRepository.findByIdsWithProductActive(variantIds, businessId, conn);
  const byId = new Map(rows.map((row) => [row.id, row]));

  const missing = variantIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw invalidReference('Algunas variantes no pertenecen al negocio', { variantIds: missing });
  }

  return byId;
}

function assertAllActive(items, variantsById) {
  const inactive = items
    .map((item) => item.variantId)
    .filter((variantId) => {
      const variant = variantsById.get(variantId);
      return !variant.active || !variant.productActive;
    });

  if (inactive.length > 0) {
    throw new AppError('No se puede ingresar stock a variantes inactivas', 422, 'VARIANT_INACTIVE', {
      variantIds: [...new Set(inactive)],
    });
  }
}

export async function hydrateMovement(businessId, movementId, conn = pool) {
  const movement = await movementsRepository.findById(movementId, businessId, conn);
  if (!movement) return null;

  const items = await movementsRepository.findItemsByMovementId(movementId, businessId, conn);
  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const values =
    variantIds.length > 0 ? await variantsRepository.findValuesByVariantIds(variantIds, businessId, conn) : [];

  const valuesByVariant = new Map();
  for (const row of values) {
    const list = valuesByVariant.get(row.variantId) ?? [];
    list.push({ attributeId: row.attributeId, value: row.value });
    valuesByVariant.set(row.variantId, list);
  }

  return {
    ...movement,
    items: items.map((item) => ({ ...item, values: valuesByVariant.get(item.variantId) ?? [] })),
  };
}

// Lo que devuelven ingreso y egreso: el movimiento completo más `ref` (I-0058 / E-0013) y `units`
// (total de unidades, siempre positivo; el signo + o − lo pone quien lo muestra).
async function stockMovementResponse(businessId, movementId, conn) {
  const movement = await hydrateMovement(businessId, movementId, conn);
  return {
    ...movement,
    ref: movementRef(movement.type, movement.id),
    units: movement.items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

export async function stockIn(businessId, userId, { reason, items }) {
  return withTransaction(async (conn) => {
    const variantsById = await loadVariantsForItems(businessId, items, conn);
    assertAllActive(items, variantsById);

    const normalizedItems = items.map((item) => ({
      ...item,
      unitPrice: item.unitCost !== undefined ? normalizePrice(item.unitCost) : null,
    }));

    const movementId = await movementsRepository.create(
      { businessId, userId, type: MOVEMENT_TYPES.STOCK_IN, reason: reason ?? null, details: null },
      conn,
    );

    await movementsRepository.createItems(
      businessId,
      movementId,
      normalizedItems.map((item) => ({ variantId: item.variantId, quantity: item.quantity, unitPrice: item.unitPrice })),
      conn,
    );

    const stockChanges = await stockService.increase(conn, businessId, items);

    await movementsRepository.updateDetails(
      movementId,
      businessId,
      { stockChanges: stockChanges.map((change) => ({ ...change, delta: change.after - change.before })) },
      conn,
    );

    return stockMovementResponse(businessId, movementId, conn);
  });
}

export async function stockOut(businessId, userId, { reason, items }) {
  return withTransaction(async (conn) => {
    await loadVariantsForItems(businessId, items, conn);

    const movementId = await movementsRepository.create(
      { businessId, userId, type: MOVEMENT_TYPES.STOCK_OUT, reason, details: null },
      conn,
    );

    await movementsRepository.createItems(
      businessId,
      movementId,
      items.map((item) => ({ variantId: item.variantId, quantity: item.quantity, unitPrice: null })),
      conn,
    );

    const stockChanges = await stockService.decrease(conn, businessId, items);

    await movementsRepository.updateDetails(
      movementId,
      businessId,
      { stockChanges: stockChanges.map((change) => ({ ...change, delta: change.after - change.before })) },
      conn,
    );

    return stockMovementResponse(businessId, movementId, conn);
  });
}

export function resolveDateRange(from, to) {
  const fromUtc = from ? new Date(`${from}T00:00:00${BUSINESS_UTC_OFFSET}`) : undefined;
  let toUtc;
  if (to) {
    const toStart = new Date(`${to}T00:00:00${BUSINESS_UTC_OFFSET}`);
    toUtc = new Date(toStart.getTime() + 24 * 60 * 60 * 1000);
  }
  return { fromUtc, toUtc };
}

export async function search(businessId, { type, status, from, to, userId, variantId, page, limit }) {
  const { fromUtc, toUtc } = resolveDateRange(from, to);

  const { total, rows } = await movementsRepository.search(businessId, {
    type,
    status,
    fromUtc,
    toUtc,
    userId,
    variantId,
    page,
    limit,
  });

  const aggregates = await movementsRepository.getItemsAggregates(businessId, rows.map((row) => row.id));

  return {
    items: rows.map((row) => ({
      ...row,
      itemsCount: aggregates.get(row.id)?.itemsCount ?? 0,
      totalQuantity: aggregates.get(row.id)?.totalQuantity ?? 0,
    })),
    page,
    limit,
    total,
  };
}

export async function getById(businessId, id) {
  const movement = await hydrateMovement(businessId, id);
  if (!movement) {
    throw AppError.notFound();
  }
  return movement;
}
