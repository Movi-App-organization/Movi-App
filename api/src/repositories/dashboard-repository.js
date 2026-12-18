import { pool } from '../config/db.js';

// Una venta está pendiente si es activa y no está pagada por completo o no se entregó (decisión 12).
const PENDING_CONDITION = "m.type = 'sale' AND m.status = 'active' AND (s.payment_status <> 'paid' OR s.delivery_status <> 'delivered')";

// Ventas finalizadas (activas, pagadas por completo y entregadas) cuyo momento de finalización cae en
// [fromUtc, toUtc). Se finaliza cuando se completa lo último que faltaba: el último cobro activo o la
// entrega (o la creación, si la venta no necesitó ninguno de los dos, como una de total 0).
// Una consulta, sin importar cuántas ventas haya.
export async function soldBetween(businessId, fromUtc, toUtc, conn = pool) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS sales, COALESCE(SUM(t.total), 0) AS sold
     FROM (
       SELECT s.total,
              GREATEST(m.created_at, COALESCE(MAX(sp.created_at), m.created_at), s.delivered_at) AS finalized_at
       FROM sales s
       JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
       LEFT JOIN sale_payments sp
         ON sp.business_id = s.business_id AND sp.sale_id = s.movement_id AND sp.status = 'active'
       WHERE s.business_id = ? AND m.type = 'sale' AND m.status = 'active'
         AND s.payment_status = 'paid' AND s.delivery_status = 'delivered'
         AND m.created_at < ?
       GROUP BY s.movement_id, s.total, m.created_at, s.delivered_at
     ) t
     WHERE t.finalized_at >= ? AND t.finalized_at < ?`,
    [businessId, toUtc, fromUtc, toUtc],
  );
  return { sales: Number(rows[0].sales), sold: rows[0].sold };
}

export async function countPending(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS n
     FROM sales s JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
     WHERE s.business_id = ? AND ${PENDING_CONDITION}`,
    [businessId],
  );
  return Number(rows[0].n);
}

export async function findPending(businessId, limit, conn = pool) {
  const [rows] = await conn.query(
    `SELECT m.id, m.created_at, s.customer_name, s.total, s.paid_amount, s.payment_status, s.delivery_status
     FROM sales s JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
     WHERE s.business_id = ? AND ${PENDING_CONDITION}
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ?`,
    [businessId, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    customerName: row.customer_name,
    total: row.total,
    paidAmount: row.paid_amount,
    paymentStatus: row.payment_status,
    deliveryStatus: row.delivery_status,
  }));
}

// Productos activos sin stock: sus variantes activas suman 0 (misma regla que `stock=out` de GET /products).
export async function countOutOfStock(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS n FROM (
       SELECT p.id
       FROM products p
       LEFT JOIN variants v ON v.business_id = p.business_id AND v.product_id = p.id AND v.active = 1
       WHERE p.business_id = ? AND p.active = 1
       GROUP BY p.id
       HAVING COALESCE(SUM(v.stock), 0) = 0
     ) t`,
    [businessId],
  );
  return Number(rows[0].n);
}
