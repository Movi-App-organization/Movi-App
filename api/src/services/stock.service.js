import { pool } from '../config/db.js';
import { AppError } from '../utils/AppError.js';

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
    throw AppError.conflict('Stock insuficiente', 'INSUFFICIENT_STOCK', insufficient);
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
