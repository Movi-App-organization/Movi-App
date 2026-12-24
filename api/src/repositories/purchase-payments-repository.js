import { pool } from '../config/db.js';

export async function create({ businessId, purchaseId, extraCostId, amount, method, userId }, conn) {
  await conn.query(
    `INSERT INTO purchase_payments (business_id, purchase_id, extra_cost_id, amount, payment_method, user_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [businessId, purchaseId, extraCostId ?? null, amount, method, userId],
  );
}

// Todos los pagos de la compra, también los anulados, del más viejo al más nuevo.
export async function findByPurchaseId(purchaseId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT pp.id, pp.extra_cost_id, pp.payment_method, pp.amount, pp.created_at, pp.status, pp.user_id, u.name AS user_name
     FROM purchase_payments pp
     JOIN users u ON u.id = pp.user_id
     WHERE pp.business_id = ? AND pp.purchase_id = ?
     ORDER BY pp.id`,
    [businessId, purchaseId],
  );
  return rows.map((row) => ({
    id: row.id,
    extraCostId: row.extra_cost_id,
    method: row.payment_method,
    amount: row.amount,
    user: { id: row.user_id, name: row.user_name },
    createdAt: row.created_at,
    status: row.status,
  }));
}

export async function findByIdForUpdate(id, purchaseId, businessId, conn) {
  const [rows] = await conn.query(
    'SELECT id, status FROM purchase_payments WHERE business_id = ? AND purchase_id = ? AND id = ? FOR UPDATE',
    [businessId, purchaseId, id],
  );
  return rows[0] ?? null;
}

export async function markVoided(id, businessId, { userId, reason }, conn) {
  await conn.query(
    `UPDATE purchase_payments SET status = 'voided', voided_at = CURRENT_TIMESTAMP, voided_by = ?, void_reason = ?
     WHERE business_id = ? AND id = ?`,
    [userId, reason, businessId, id],
  );
}

export async function findActiveIdsForUpdate(purchaseId, businessId, conn) {
  const [rows] = await conn.query(
    `SELECT id FROM purchase_payments
     WHERE business_id = ? AND purchase_id = ? AND status = 'active' ORDER BY id FOR UPDATE`,
    [businessId, purchaseId],
  );
  return rows.map((row) => row.id);
}

export async function markVoidedMany(ids, businessId, { userId, reason, at }, conn) {
  if (ids.length === 0) return;
  await conn.query(
    `UPDATE purchase_payments SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ?
     WHERE business_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
    [at, userId, reason, businessId, ...ids],
  );
}

export async function reactivateMany(ids, purchaseId, businessId, conn) {
  if (ids.length === 0) return;
  await conn.query(
    `UPDATE purchase_payments SET status = 'active', voided_at = NULL, voided_by = NULL, void_reason = NULL
     WHERE business_id = ? AND purchase_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
    [businessId, purchaseId, ...ids],
  );
}

// Suma de los pagos activos por concepto: Map de extraCostId (null = mercadería) a string DECIMAL.
export async function sumActiveByConcept(purchaseId, businessId, conn) {
  const [rows] = await conn.query(
    `SELECT extra_cost_id, SUM(amount) AS paid FROM purchase_payments
     WHERE business_id = ? AND purchase_id = ? AND status = 'active'
     GROUP BY extra_cost_id`,
    [businessId, purchaseId],
  );
  return new Map(rows.map((row) => [row.extra_cost_id, String(row.paid)]));
}
