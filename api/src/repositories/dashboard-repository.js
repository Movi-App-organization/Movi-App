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

// Variantes activas, de productos activos, que cumplen `condition` (SQL fijo de este archivo, nunca
// datos del pedido), la de menor stock primero. `total` cuenta todas las que cumplen, antes del LIMIT.
async function findVariantsByStock(condition, businessId, limit, conn) {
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
       AND ${condition}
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

// Stock bajo: 0 < stock <= umbral. Sin fila de configuración el umbral es NULL, y con umbral 0 ningún
// stock cumple: en los dos casos no vuelve nada.
export async function findLowStock(businessId, limit, conn = pool) {
  return findVariantsByStock('v.stock > 0 AND v.stock <= bs.low_stock_threshold', businessId, limit, conn);
}

// Falta de stock: en 0, o hasta el umbral. Sin configuración o con umbral 0 quedan solo las de 0.
export async function findStockShortage(businessId, limit, conn = pool) {
  return findVariantsByStock('(v.stock = 0 OR v.stock <= bs.low_stock_threshold)', businessId, limit, conn);
}

// Ventas activas creadas en [fromUtc, toUtc), pendientes incluidas. No cuentan las ventas de reemplazo de
// un cambio: son las que alguna devolución nombra en details.exchangeSaleId (null en un reintegro).
export async function countSalesBetween(businessId, fromUtc, toUtc, conn = pool) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS n
     FROM sales s JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
     WHERE s.business_id = ? AND m.type = 'sale' AND m.status = 'active'
       AND m.created_at >= ? AND m.created_at < ?
       AND m.id NOT IN (
         SELECT COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(r.details, '$.exchangeSaleId')) AS UNSIGNED), 0)
         FROM movements r
         WHERE r.business_id = ? AND r.type = 'return'
       )`,
    [businessId, fromUtc, toUtc, businessId],
  );
  return Number(rows[0].n);
}

// Lo cobrado (cobros activos, por fecha de cobro) y lo reintegrado (devoluciones activas, por fecha de
// devolución) en [fromUtc, toUtc), cada uno por separado.
export async function sumCollectedBetween(businessId, fromUtc, toUtc, conn = pool) {
  const [rows] = await conn.query(
    `SELECT
       (SELECT CAST(COALESCE(SUM(sp.amount), 0) AS DECIMAL(20,2))
        FROM sale_payments sp
        JOIN movements m ON m.business_id = sp.business_id AND m.id = sp.sale_id
        WHERE sp.business_id = ? AND sp.status = 'active' AND m.status = 'active'
          AND sp.created_at >= ? AND sp.created_at < ?) AS collected,
       (SELECT CAST(COALESCE(SUM(CAST(JSON_UNQUOTE(JSON_EXTRACT(r.details, '$.refundAmount')) AS DECIMAL(12,2))), 0) AS DECIMAL(20,2))
        FROM movements r
        WHERE r.business_id = ? AND r.type = 'return' AND r.status = 'active'
          AND r.created_at >= ? AND r.created_at < ?) AS refunded`,
    [businessId, fromUtc, toUtc, businessId, fromUtc, toUtc],
  );
  return { collected: rows[0].collected, refunded: rows[0].refunded };
}

// Pagos activos de compras activas, por fecha de pago en [fromUtc, toUtc).
export async function sumPurchasePaymentsBetween(businessId, fromUtc, toUtc, conn = pool) {
  const [rows] = await conn.query(
    `SELECT CAST(COALESCE(SUM(pp.amount), 0) AS DECIMAL(20,2)) AS total
     FROM purchase_payments pp
     JOIN movements m ON m.business_id = pp.business_id AND m.id = pp.purchase_id
     WHERE pp.business_id = ? AND pp.status = 'active' AND m.status = 'active'
       AND pp.created_at >= ? AND pp.created_at < ?`,
    [businessId, fromUtc, toUtc],
  );
  return rows[0].total;
}

// Deuda de las compras activas: mercadería + adicionales − pagado. `count` cuenta las que deben algo.
export async function sumPurchaseDebt(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT CAST(COALESCE(SUM(t.debt), 0) AS DECIMAL(20,2)) AS total, COUNT(*) AS n
     FROM (
       SELECT pu.goods_total - pu.paid_amount + COALESCE(
                (SELECT SUM(pec.amount - pec.paid_amount) FROM purchase_extra_costs pec
                 WHERE pec.business_id = pu.business_id AND pec.purchase_id = pu.movement_id), 0) AS debt
       FROM purchases pu
       JOIN movements m ON m.business_id = pu.business_id AND m.id = pu.movement_id
       WHERE pu.business_id = ? AND m.status = 'active'
     ) t
     WHERE t.debt > 0`,
    [businessId],
  );
  return { total: rows[0].total, count: Number(rows[0].n) };
}

// Stock actual valorizado al costo de cada variante. Solo variantes activas de productos activos.
export async function sumStockValue(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT CAST(COALESCE(SUM(v.stock * v.cost), 0) AS DECIMAL(20,2)) AS total
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     WHERE v.business_id = ? AND v.active = 1 AND p.active = 1`,
    [businessId],
  );
  return rows[0].total;
}
