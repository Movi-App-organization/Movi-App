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

// Variantes activas, de productos activos, con stock 0. Cada variante cuenta por separado.
export async function countOutOfStock(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS n
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     WHERE v.business_id = ? AND v.active = 1 AND p.active = 1 AND v.stock = 0`,
    [businessId],
  );
  return Number(rows[0].n);
}

// Variantes activas, de productos activos, con 0 < stock <= umbral. Sin fila de configuración el
// umbral es NULL, y con umbral 0 ningún stock cumple: en los dos casos no vuelve nada.
// `total` cuenta todas las que cumplen, antes del LIMIT.
export async function findLowStock(businessId, limit, conn = pool) {
  const [rows] = await conn.query(
    `SELECT v.id, v.product_id, p.name, v.stock, COUNT(*) OVER() AS total,
            (SELECT GROUP_CONCAT(av.value ORDER BY av.attribute_id SEPARATOR ' · ')
             FROM variant_values vv
             JOIN attribute_values av ON av.business_id = vv.business_id AND av.id = vv.attribute_value_id
             WHERE vv.business_id = v.business_id AND vv.variant_id = v.id) AS label
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     LEFT JOIN business_settings bs ON bs.business_id = v.business_id
     WHERE v.business_id = ? AND v.active = 1 AND p.active = 1
       AND v.stock > 0 AND v.stock <= bs.low_stock_threshold
     ORDER BY v.stock ASC, p.name ASC, v.id ASC
     LIMIT ?`,
    [businessId, limit],
  );
  return {
    total: Number(rows[0]?.total ?? 0),
    items: rows.map((row) => ({
      variantId: row.id,
      productId: row.product_id,
      productName: row.name,
      label: row.label ?? '',
      stock: row.stock,
    })),
  };
}
