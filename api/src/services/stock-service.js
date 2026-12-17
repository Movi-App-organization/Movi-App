import { pool } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import * as variantsRepository from '../repositories/variants-repository.js';

function assertTxConn(conn) {
  if (conn === pool) {
    throw new Error('stock.service requiere una conexión de transacción, no el pool');
  }
}

async function lockVariants(conn, businessId, variantIds) {
  const placeholders = variantIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT id, stock FROM variants WHERE business_id = ? AND id IN (${placeholders}) ORDER BY id FOR UPDATE`,
    [businessId, ...variantIds],
  );

  const stockByVariant = new Map(rows.map((row) => [row.id, row.stock]));
  const missing = variantIds.filter((id) => !stockByVariant.has(id));
  if (missing.length > 0) {
    throw AppError.notFound('Variante no encontrada', 'NOT_FOUND', { variantIds: missing });
  }

  return stockByVariant;
}

// Único formato de INSUFFICIENT_STOCK en toda la API:
// details = [{ variantId, name, available, requested }], con name = "Producto · valores".
// `shortages` trae { variantId, available, requested }. Se usa con `throw await`.
export async function insufficientStockError(conn, businessId, shortages) {
  const names = await variantsRepository.findDisplayNames(
    shortages.map((shortage) => shortage.variantId),
    businessId,
    conn,
  );
  return AppError.conflict(
    'Stock insuficiente',
    'INSUFFICIENT_STOCK',
    shortages.map(({ variantId, available, requested }) => ({
      variantId,
      name: names.get(variantId) ?? `Variante ${variantId}`,
      available,
      requested,
    })),
  );
}

export async function increase(conn, businessId, items) {
  assertTxConn(conn);
  if (items.length === 0) return [];

  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const stockByVariant = await lockVariants(conn, businessId, variantIds);

  const results = [];
  for (const item of items) {
    const before = stockByVariant.get(item.variantId);
    const after = before + item.quantity;
    await conn.query('UPDATE variants SET stock = ? WHERE id = ? AND business_id = ?', [
      after,
      item.variantId,
      businessId,
    ]);
    stockByVariant.set(item.variantId, after);
    results.push({ variantId: item.variantId, before, after });
  }

  return results;
}

export async function decrease(conn, businessId, items) {
  assertTxConn(conn);
  if (items.length === 0) return [];

  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const stockByVariant = await lockVariants(conn, businessId, variantIds);

  const planned = [];
  const insufficient = [];

  for (const item of items) {
    const before = stockByVariant.get(item.variantId);
    const after = before - item.quantity;
    if (after < 0) {
      insufficient.push({ variantId: item.variantId, available: before, requested: item.quantity });
    }
    planned.push({ variantId: item.variantId, before, after });
    stockByVariant.set(item.variantId, after);
  }

  if (insufficient.length > 0) {
    throw await insufficientStockError(conn, businessId, insufficient);
  }

  for (const { variantId, after } of planned) {
    await conn.query('UPDATE variants SET stock = ? WHERE id = ? AND business_id = ?', [
      after,
      variantId,
      businessId,
    ]);
  }

  return planned;
}

// Para deltas con signo sobre varias variantes (anulación de movimientos). Bloquea todas juntas
// y calcula el resultado sin escribir, así quien llama puede validar todo antes de aplicar.
export async function planDeltas(conn, businessId, deltas) {
  assertTxConn(conn);
  const planned = [];
  const insufficient = [];
  if (deltas.size === 0) return { planned, insufficient };

  const stockByVariant = await lockVariants(conn, businessId, [...deltas.keys()]);

  for (const [variantId, delta] of deltas) {
    const before = stockByVariant.get(variantId);
    const after = before + delta;
    if (after < 0) {
      insufficient.push({ variantId, available: before, requested: -delta });
    }
    planned.push({ variantId, before, after });
  }

  return { planned, insufficient };
}

// `planned` tiene que venir de planDeltas, en la misma transacción y sin faltantes.
export async function applyPlanned(conn, businessId, planned) {
  assertTxConn(conn);

  for (const { variantId, after } of planned) {
    await conn.query('UPDATE variants SET stock = ? WHERE id = ? AND business_id = ?', [
      after,
      variantId,
      businessId,
    ]);
  }
}
