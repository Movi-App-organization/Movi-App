import { pool } from '../config/db.js';

// Ventas activas con cobro pendiente o parcial, entregadas o no.
export async function sumCustomerDebt(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT CAST(COALESCE(SUM(s.total - s.paid_amount), 0) AS DECIMAL(20,2)) AS total, COUNT(*) AS n
     FROM sales s
     JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
     WHERE s.business_id = ? AND m.type = 'sale' AND m.status = 'active'
       AND s.payment_status IN ('pending', 'partial')`,
    [businessId],
  );
  return { total: Number(rows[0].total), count: Number(rows[0].n) };
}
