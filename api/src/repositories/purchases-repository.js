import { pool } from '../config/db.js';

export async function create({ businessId, movementId, goodsTotal }, conn) {
  await conn.query('INSERT INTO purchases (movement_id, business_id, goods_total) VALUES (?, ?, ?)', [
    movementId,
    businessId,
    goodsTotal,
  ]);
}

export async function createExtraCosts(businessId, purchaseId, extraCosts, conn) {
  if (extraCosts.length === 0) return;

  const placeholders = extraCosts.map(() => '(?, ?, ?, ?)').join(', ');
  await conn.query(
    `INSERT INTO purchase_extra_costs (business_id, purchase_id, concept, amount) VALUES ${placeholders}`,
    extraCosts.flatMap(({ concept, amount }) => [businessId, purchaseId, concept, amount]),
  );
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
