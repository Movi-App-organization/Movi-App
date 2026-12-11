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

// Devuelve la suma como string DECIMAL.
export async function sumActiveBySale(saleId, businessId, conn) {
  const [rows] = await conn.query(
    `SELECT COALESCE(SUM(amount), 0) AS paid FROM sale_payments
     WHERE business_id = ? AND sale_id = ? AND status = 'active'`,
    [businessId, saleId],
  );
  return String(rows[0].paid);
}
