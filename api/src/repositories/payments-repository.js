import { pool } from '../config/db.js';

export async function create({ businessId, saleId, amount, method, userId }, conn) {
  const [result] = await conn.query(
    'INSERT INTO sale_payments (business_id, sale_id, amount, payment_method, user_id) VALUES (?, ?, ?, ?, ?)',
    [businessId, saleId, amount, method, userId],
  );
  return result.insertId;
}

export async function findById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, sale_id, status FROM sale_payments WHERE business_id = ? AND id = ? LIMIT 1',
    [businessId, id],
  );
  const row = rows[0];
  return row ? { id: row.id, saleId: row.sale_id, status: row.status } : null;
}

export async function findByIdForUpdate(id, businessId, conn) {
  const [rows] = await conn.query(
    'SELECT id, sale_id, status FROM sale_payments WHERE business_id = ? AND id = ? LIMIT 1 FOR UPDATE',
    [businessId, id],
  );
  const row = rows[0];
  return row ? { id: row.id, saleId: row.sale_id, status: row.status } : null;
}

export async function findBySaleId(saleId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT sp.id, sp.payment_method, sp.amount, sp.created_at, sp.status, sp.user_id, u.name AS user_name
     FROM sale_payments sp
     JOIN users u ON u.id = sp.user_id
     WHERE sp.business_id = ? AND sp.sale_id = ?
     ORDER BY sp.id`,
    [businessId, saleId],
  );

  return rows.map((row) => ({
    id: row.id,
    method: row.payment_method,
    amount: row.amount,
    user: { id: row.user_id, name: row.user_name },
    createdAt: row.created_at,
    status: row.status,
  }));
}

export async function markVoided(id, businessId, { userId, reason }, conn) {
  await conn.query(
    `UPDATE sale_payments SET status = 'voided', voided_at = CURRENT_TIMESTAMP, voided_by = ?, void_reason = ?
     WHERE business_id = ? AND id = ?`,
    [userId, reason, businessId, id],
  );
}

// Bloquea los cobros activos de una venta y devuelve sus ids.
export async function findActiveIdsBySaleForUpdate(saleId, businessId, conn) {
  const [rows] = await conn.query(
    `SELECT id FROM sale_payments WHERE business_id = ? AND sale_id = ? AND status = 'active' ORDER BY id FOR UPDATE`,
    [businessId, saleId],
  );
  return rows.map((row) => row.id);
}

export async function lockByIds(ids, saleId, businessId, conn) {
  if (ids.length === 0) return;

  const placeholders = ids.map(() => '?').join(',');
  await conn.query(
    `SELECT id FROM sale_payments WHERE business_id = ? AND sale_id = ? AND id IN (${placeholders})
     ORDER BY id FOR UPDATE`,
    [businessId, saleId, ...ids],
  );
}

export async function markVoidedMany(ids, businessId, { userId, reason, at }, conn) {
  if (ids.length === 0) return;

  const placeholders = ids.map(() => '?').join(',');
  await conn.query(
    `UPDATE sale_payments SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ?
     WHERE business_id = ? AND id IN (${placeholders})`,
    [at, userId, reason, businessId, ...ids],
  );
}

export async function reactivateMany(ids, saleId, businessId, conn) {
  if (ids.length === 0) return;

  const placeholders = ids.map(() => '?').join(',');
  await conn.query(
    `UPDATE sale_payments SET status = 'active', voided_at = NULL, voided_by = NULL, void_reason = NULL
     WHERE business_id = ? AND sale_id = ? AND id IN (${placeholders})`,
    [businessId, saleId, ...ids],
  );
}

// Devuelve la suma como string DECIMAL.
export async function sumActiveBySale(saleId, businessId, conn) {
  const [rows] = await conn.query(
    `SELECT COALESCE(SUM(amount), 0) AS paid FROM sale_payments
     WHERE business_id = ? AND sale_id = ? AND status = 'active'`,
    [businessId, saleId],
  );
  return String(rows[0].paid);
}
