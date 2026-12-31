import { pool } from '../config/db.js';

export async function upsert({ businessId, userId, endpoint, endpointHash, p256dh, auth }, conn = pool) {
  await conn.query(
    `INSERT INTO push_subscriptions (business_id, user_id, endpoint, endpoint_hash, p256dh, auth)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), endpoint = VALUES(endpoint),
       p256dh = VALUES(p256dh), auth = VALUES(auth)`,
    [businessId, userId, endpoint, endpointHash, p256dh, auth],
  );
}

export async function removeOwn(businessId, userId, endpointHash, conn = pool) {
  await conn.query('DELETE FROM push_subscriptions WHERE business_id = ? AND user_id = ? AND endpoint_hash = ?', [
    businessId,
    userId,
    endpointHash,
  ]);
}

export async function removeById(businessId, id, conn = pool) {
  await conn.query('DELETE FROM push_subscriptions WHERE business_id = ? AND id = ?', [businessId, id]);
}

// Solo de usuarios que hoy están activos y siguen siendo admin del negocio.
export async function findAdminSubscriptions(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
     FROM push_subscriptions ps
     JOIN user_businesses ub ON ub.user_id = ps.user_id AND ub.business_id = ps.business_id
     JOIN users u ON u.id = ps.user_id
     WHERE ps.business_id = ? AND ub.role = 'admin' AND u.active = 1`,
    [businessId],
  );
  return rows;
}

// Umbral de cada variante activa de un producto activo. Sin configuración, 0.
export async function findStockThresholds(businessId, variantIds, conn = pool) {
  const [rows] = await conn.query(
    `SELECT v.id, COALESCE(bs.low_stock_threshold, 0) AS threshold
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     LEFT JOIN business_settings bs ON bs.business_id = v.business_id
     WHERE v.business_id = ? AND v.active = 1 AND p.active = 1 AND v.id IN (?)
     ORDER BY v.id`,
    [businessId, variantIds],
  );
  // MariaDB devuelve el COALESCE como texto ('0').
  return rows.map(({ id, threshold }) => ({ id, threshold: Number(threshold) }));
}
