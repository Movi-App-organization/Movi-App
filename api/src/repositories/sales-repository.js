import { pool } from '../config/db.js';
import { escapeLike } from '../utils/escapeLike.js';

// "V-0248", "V248", "0248" o "248": búsqueda por número de venta.
const SALE_NUMBER_RE = /^(?:v-?)?(\d{1,10})$/i;

export async function create(sale, conn) {
  const deliveredBy = sale.deliveredBy ?? null;

  await conn.query(
    `INSERT INTO sales (movement_id, business_id, total, discount, paid_amount, payment_status,
       delivery_status, delivered_at, delivered_by, customer_name, customer_phone, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, IF(? IS NULL, NULL, CURRENT_TIMESTAMP), ?, ?, ?, ?)`,
    [
      sale.id,
      sale.businessId,
      sale.total,
      sale.discount,
      sale.paidAmount,
      sale.paymentStatus,
      sale.deliveryStatus,
      deliveredBy,
      deliveredBy,
      sale.customerName,
      sale.customerPhone,
      sale.notes ?? null,
    ],
  );
}

export async function findById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT s.movement_id, s.total, s.discount, s.paid_amount, s.payment_status, s.delivery_status,
            s.delivered_at, s.delivered_by, db.name AS delivered_by_name,
            s.customer_name, s.customer_phone, s.notes,
            m.status, m.created_at, m.user_id, u.name AS user_name
     FROM sales s
     JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
     JOIN users u ON u.id = m.user_id
     LEFT JOIN users db ON db.id = s.delivered_by
     WHERE s.business_id = ? AND s.movement_id = ?
     LIMIT 1`,
    [businessId, id],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.movement_id,
    createdAt: row.created_at,
    user: { id: row.user_id, name: row.user_name },
    status: row.status,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    notes: row.notes,
    total: row.total,
    discount: row.discount,
    paidAmount: row.paid_amount,
    paymentStatus: row.payment_status,
    delivery: {
      status: row.delivery_status,
      at: row.delivered_at,
      by: row.delivered_by ? { id: row.delivered_by, name: row.delivered_by_name } : null,
    },
  };
}

// Bloquea la venta y su movimiento.
export async function findByIdForUpdate(id, businessId, conn) {
  const [rows] = await conn.query(
    `SELECT s.movement_id, s.total, s.paid_amount, s.payment_status, s.delivery_status, m.status
     FROM sales s
     JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
     WHERE s.business_id = ? AND s.movement_id = ?
     FOR UPDATE`,
    [businessId, id],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.movement_id,
    total: row.total,
    paidAmount: row.paid_amount,
    paymentStatus: row.payment_status,
    deliveryStatus: row.delivery_status,
    status: row.status,
  };
}

export async function search(
  businessId,
  { status, paymentStatus, deliveryStatus, fromUtc, toUtc, q, page, limit },
  conn = pool,
) {
  const conditions = ['s.business_id = ?', 'm.status = ?'];
  const params = [businessId, status];

  if (paymentStatus) {
    conditions.push('s.payment_status = ?');
    params.push(paymentStatus);
  }
  if (deliveryStatus) {
    conditions.push('s.delivery_status = ?');
    params.push(deliveryStatus);
  }
  if (fromUtc) {
    conditions.push('m.created_at >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    conditions.push('m.created_at < ?');
    params.push(toUtc);
  }
  if (q) {
    const like = `%${escapeLike(q)}%`;
    const matches = ["s.customer_name LIKE ? ESCAPE '\\\\'", "s.customer_phone LIKE ? ESCAPE '\\\\'"];
    params.push(like, like);

    const number = SALE_NUMBER_RE.exec(q);
    if (number) {
      matches.push('s.movement_id = ?');
      params.push(Number(number[1]));
    }
    conditions.push(`(${matches.join(' OR ')})`);
  }

  const from = `FROM sales s
     JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id
     JOIN users u ON u.id = m.user_id
     WHERE ${conditions.join(' AND ')}`;

  const [countRows] = await conn.query(`SELECT COUNT(*) AS total ${from}`, params);

  const [rows] = await conn.query(
    `SELECT s.movement_id, s.customer_name, s.total, s.paid_amount, s.payment_status, s.delivery_status,
            m.status, m.created_at, m.user_id, u.name AS user_name
     ${from}
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );

  return {
    total: countRows[0].total,
    rows: rows.map((row) => ({
      id: row.movement_id,
      createdAt: row.created_at,
      user: { id: row.user_id, name: row.user_name },
      customerName: row.customer_name,
      total: row.total,
      paidAmount: row.paid_amount,
      paymentStatus: row.payment_status,
      deliveryStatus: row.delivery_status,
      status: row.status,
    })),
  };
}

// La fecha y el usuario de la venta se cargan recién cuando está todo entregado.
export async function updateDelivery(id, businessId, { status, userId }, conn) {
  const deliveredBy = status === 'delivered' ? userId : null;
  await conn.query(
    `UPDATE sales SET delivery_status = ?, delivered_at = IF(? IS NULL, NULL, CURRENT_TIMESTAMP), delivered_by = ?
     WHERE business_id = ? AND movement_id = ?`,
    [status, deliveredBy, deliveredBy, businessId, id],
  );
}

export async function updatePayment(id, businessId, { paidAmount, paymentStatus }, conn) {
  await conn.query('UPDATE sales SET paid_amount = ?, payment_status = ? WHERE business_id = ? AND movement_id = ?', [
    paidAmount,
    paymentStatus,
    businessId,
    id,
  ]);
}

// Total de varias ventas en una consulta: Map id -> total ("12000.00").
export async function findTotalsByIds(ids, businessId, conn = pool) {
  if (ids.length === 0) return new Map();
  const [rows] = await conn.query(
    `SELECT movement_id, total FROM sales WHERE business_id = ? AND movement_id IN (${ids.map(() => '?').join(',')})`,
    [businessId, ...ids],
  );
  return new Map(rows.map((row) => [row.movement_id, row.total]));
}

// Ventas activas sin entregar que incluyen alguna de estas variantes en una fila pendiente (una fila ya
// entregada no cuenta), de la más vieja a la más nueva.
export async function findPendingDeliveries(businessId, variantIds, conn) {
  if (variantIds.length === 0) return [];
  const [rows] = await conn.query(
    `SELECT DISTINCT s.movement_id AS sale_id, s.customer_name
     FROM sales s
     JOIN movements m ON m.business_id = s.business_id AND m.id = s.movement_id AND m.status = 'active'
     JOIN movement_items mi ON mi.business_id = s.business_id AND mi.movement_id = s.movement_id
     WHERE s.business_id = ? AND s.delivery_status <> 'delivered' AND mi.is_delivered = 0
       AND mi.variant_id IN (${variantIds.map(() => '?').join(',')})
     ORDER BY s.movement_id`,
    [businessId, ...variantIds],
  );
  return rows.map((row) => ({ saleId: row.sale_id, customerName: row.customer_name }));
}
