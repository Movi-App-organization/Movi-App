import { pool } from '../config/db.js';

export async function create({ businessId, movementId, goodsTotal, supplierName }, conn) {
  await conn.query('INSERT INTO purchases (movement_id, business_id, goods_total, supplier_name) VALUES (?, ?, ?, ?)', [
    movementId,
    businessId,
    goodsTotal,
    supplierName ?? null,
  ]);
}

// De a uno, para saber el id de cada adicional.
export async function createExtraCost({ businessId, purchaseId, concept, amount }, conn) {
  const [result] = await conn.query(
    'INSERT INTO purchase_extra_costs (business_id, purchase_id, concept, amount) VALUES (?, ?, ?, ?)',
    [businessId, purchaseId, concept, amount],
  );
  return result.insertId;
}

export async function findExtraCosts(purchaseId, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, concept, amount FROM purchase_extra_costs WHERE business_id = ? AND purchase_id = ? ORDER BY id',
    [businessId, purchaseId],
  );
  return rows.map(({ id, concept, amount }) => ({ id, concept, amount }));
}

// Último costo de compra (sin adicionales) de cada variante, según su última compra activa.
// Las que nunca se compraron no vienen en el Map.
export async function findLastPurchaseCosts(variantIds, businessId, conn = pool) {
  if (variantIds.length === 0) return new Map();

  const placeholders = variantIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT mi.variant_id, mi.unit_price
     FROM movement_items mi
     JOIN (
       SELECT i.variant_id, MAX(i.movement_id) AS movement_id
       FROM movement_items i
       JOIN movements m ON m.business_id = i.business_id AND m.id = i.movement_id
       WHERE i.business_id = ? AND i.variant_id IN (${placeholders}) AND i.unit_price IS NOT NULL
         AND m.type = 'stock_in' AND m.status = 'active'
       GROUP BY i.variant_id
     ) last ON last.variant_id = mi.variant_id AND last.movement_id = mi.movement_id
     WHERE mi.business_id = ?`,
    [businessId, ...variantIds, businessId],
  );
  return new Map(rows.map((row) => [row.variant_id, row.unit_price]));
}

const mapPurchase = (row) =>
  row
    ? { id: row.movement_id, supplierName: row.supplier_name, goodsTotal: row.goods_total, paidAmount: row.paid_amount }
    : null;

export async function findById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT movement_id, supplier_name, goods_total, paid_amount FROM purchases WHERE business_id = ? AND movement_id = ?',
    [businessId, id],
  );
  return mapPurchase(rows[0]);
}

export async function findByIdForUpdate(id, businessId, conn) {
  const [rows] = await conn.query(
    `SELECT movement_id, supplier_name, goods_total, paid_amount FROM purchases
     WHERE business_id = ? AND movement_id = ? FOR UPDATE`,
    [businessId, id],
  );
  return mapPurchase(rows[0]);
}

export async function findExtraCostsWithPaid(purchaseId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT id, concept, amount, paid_amount FROM purchase_extra_costs
     WHERE business_id = ? AND purchase_id = ? ORDER BY id`,
    [businessId, purchaseId],
  );
  return rows.map((row) => ({ id: row.id, concept: row.concept, amount: row.amount, paidAmount: row.paid_amount }));
}

export async function updatePayment(id, businessId, { paidAmount, paymentStatus }, conn) {
  await conn.query(
    'UPDATE purchases SET paid_amount = ?, payment_status = ? WHERE business_id = ? AND movement_id = ?',
    [paidAmount, paymentStatus, businessId, id],
  );
}

export async function updateExtraCostPayment(id, businessId, { paidAmount, paymentStatus }, conn) {
  await conn.query(
    'UPDATE purchase_extra_costs SET paid_amount = ?, payment_status = ? WHERE business_id = ? AND id = ?',
    [paidAmount, paymentStatus, businessId, id],
  );
}
