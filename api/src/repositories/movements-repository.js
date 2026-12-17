import { pool } from '../config/db.js';

const DETAILS_PRODUCT_ID = "CAST(JSON_UNQUOTE(JSON_EXTRACT(m.details, '$.productId')) AS UNSIGNED)";
const DETAILS_EXCHANGE_SALE_ID = "CAST(JSON_UNQUOTE(JSON_EXTRACT(m.details, '$.exchangeSaleId')) AS UNSIGNED)";

function mapVoided(row) {
  return {
    at: row.voided_at,
    by: row.voided_by ? { id: row.voided_by, name: row.voided_by_name } : null,
    reason: row.void_reason,
  };
}

export async function create({ businessId, userId, type, reason, details, movementRefId }, conn) {
  const [result] = await conn.query(
    'INSERT INTO movements (business_id, user_id, type, reason, details, movement_ref_id) VALUES (?, ?, ?, ?, ?, ?)',
    [businessId, userId, type, reason ?? null, details ? JSON.stringify(details) : null, movementRefId ?? null],
  );
  return result.insertId;
}

export async function createItems(businessId, movementId, items, conn) {
  if (items.length === 0) return;

  const rows = items.map((item) => [
    businessId,
    movementId,
    item.variantId,
    item.quantity,
    item.unitPrice ?? null,
    item.discount ?? '0.00',
    item.restock === false ? 0 : 1,
  ]);
  const placeholders = rows.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
  const params = rows.flat();

  await conn.query(
    `INSERT INTO movement_items (business_id, movement_id, variant_id, quantity, unit_price, discount, restock)
     VALUES ${placeholders}`,
    params,
  );
}

export async function updateDetails(id, businessId, details, conn) {
  await conn.query('UPDATE movements SET details = ? WHERE id = ? AND business_id = ?', [
    JSON.stringify(details),
    id,
    businessId,
  ]);
}

export async function findByIdForUpdate(id, businessId, conn) {
  const [rows] = await conn.query(
    'SELECT id, type, status, details FROM movements WHERE business_id = ? AND id = ? LIMIT 1 FOR UPDATE',
    [businessId, id],
  );
  return rows[0] ?? null;
}

export async function markVoided(id, businessId, { userId, reason, at }, conn) {
  await conn.query(
    `UPDATE movements SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ?
     WHERE id = ? AND business_id = ?`,
    [at, userId, reason, id, businessId],
  );
}

export async function markActive(id, businessId, conn) {
  await conn.query(
    `UPDATE movements SET status = 'active', voided_at = NULL, voided_by = NULL, void_reason = NULL
     WHERE id = ? AND business_id = ?`,
    [id, businessId],
  );
}

// Movimientos activos que tocan el producto, sin contar `excludeId`. Las ediciones se
// reconocen por details.productId (pueden no tener items) y el resto por sus items.
export async function hasOtherActiveMovements(businessId, productId, excludeId, conn) {
  const [rows] = await conn.query(
    `SELECT 1 FROM movements m
     WHERE m.business_id = ? AND m.status = 'active' AND m.id <> ?
       AND (
         ${DETAILS_PRODUCT_ID} = ?
         OR EXISTS (
           SELECT 1 FROM movement_items mi
           JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
           WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND v.product_id = ?
         )
       )
     LIMIT 1`,
    [businessId, excludeId, productId, productId],
  );
  return rows.length > 0;
}

export async function hasLaterActiveEdit(businessId, productId, movementId, conn) {
  const [rows] = await conn.query(
    `SELECT 1 FROM movements m
     WHERE m.business_id = ? AND m.type = 'product_edit' AND m.status = 'active' AND m.id > ?
       AND ${DETAILS_PRODUCT_ID} = ?
     LIMIT 1`,
    [businessId, movementId, productId],
  );
  return rows.length > 0;
}

// Ids de las devoluciones activas de una venta (vacío si no tiene).
export async function findActiveReturnIds(businessId, saleId, conn) {
  const [rows] = await conn.query(
    `SELECT m.id FROM movements m
     WHERE m.business_id = ? AND m.type = 'return' AND m.status = 'active' AND m.movement_ref_id = ?
     ORDER BY m.id`,
    [businessId, saleId],
  );
  return rows.map((row) => row.id);
}

// Si la venta nació de un cambio: alguna devolución la nombra en details.exchangeSaleId.
// Con `activeOnly` solo cuentan las devoluciones activas.
// Devuelve los ids de esas devoluciones (vacío si la venta no nació de un cambio).
export async function findExchangeReturnIds(businessId, saleId, { activeOnly }, conn) {
  const [rows] = await conn.query(
    `SELECT m.id FROM movements m
     WHERE m.business_id = ? AND m.type = 'return' ${activeOnly ? "AND m.status = 'active'" : ''}
       AND ${DETAILS_EXCHANGE_SALE_ID} = ?
     ORDER BY m.id`,
    [businessId, saleId],
  );
  return rows.map((row) => row.id);
}

export async function isProductCreationVoided(businessId, productId, conn) {
  const [rows] = await conn.query(
    `SELECT 1 FROM movements m
     WHERE m.business_id = ? AND m.type = 'product_create' AND m.status = 'voided'
       AND ${DETAILS_PRODUCT_ID} = ?
     LIMIT 1`,
    [businessId, productId],
  );
  return rows.length > 0;
}

export async function findById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT m.id, m.type, m.status, m.reason, m.details, m.created_at,
            m.user_id, u.name AS user_name,
            m.voided_at, m.voided_by, vb.name AS voided_by_name, m.void_reason
     FROM movements m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN users vb ON vb.id = m.voided_by
     WHERE m.business_id = ? AND m.id = ?
     LIMIT 1`,
    [businessId, id],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    type: row.type,
    status: row.status,
    reason: row.reason,
    details: row.details,
    createdAt: row.created_at,
    user: { id: row.user_id, name: row.user_name },
    voided: row.status === 'voided' ? mapVoided(row) : null,
    audit: row.details?.audit ?? [],
  };
}

export async function findItemsByMovementId(movementId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT mi.variant_id, mi.quantity, mi.unit_price, mi.discount, mi.restock, v.code, v.product_id, p.name AS product_name
     FROM movement_items mi
     JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
     JOIN products p ON p.business_id = mi.business_id AND p.id = v.product_id
     WHERE mi.business_id = ? AND mi.movement_id = ?
     ORDER BY mi.id`,
    [businessId, movementId],
  );

  return rows.map((row) => ({
    variantId: row.variant_id,
    code: row.code,
    productId: row.product_id,
    productName: row.product_name,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    discount: row.discount,
    restock: Boolean(row.restock),
  }));
}

export async function search(businessId, { type, status, fromUtc, toUtc, userId, variantId, page, limit }, conn = pool) {
  const conditions = ['m.business_id = ?', 'm.status = ?'];
  const params = [businessId, status];

  if (type) {
    conditions.push('m.type = ?');
    params.push(type);
  }
  if (fromUtc) {
    conditions.push('m.created_at >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    conditions.push('m.created_at < ?');
    params.push(toUtc);
  }
  if (userId) {
    conditions.push('m.user_id = ?');
    params.push(userId);
  }
  if (variantId) {
    conditions.push(
      `(
        EXISTS (
          SELECT 1 FROM movement_items mi
          WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND mi.variant_id = ?
        )
        OR JSON_CONTAINS(m.details->'$.stockChanges', JSON_OBJECT('variantId', ?))
      )`,
    );
    params.push(variantId, variantId);
  }

  const whereClause = conditions.join(' AND ');

  const [countRows] = await conn.query(`SELECT COUNT(*) AS total FROM movements m WHERE ${whereClause}`, params);
  const total = countRows[0].total;

  const offset = (page - 1) * limit;
  const [rows] = await conn.query(
    `SELECT m.id, m.type, m.status, m.reason, m.created_at, m.user_id, u.name AS user_name,
            m.voided_at, m.voided_by, vb.name AS voided_by_name, m.void_reason
     FROM movements m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN users vb ON vb.id = m.voided_by
     WHERE ${whereClause}
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  return {
    total,
    rows: rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      reason: row.reason,
      createdAt: row.created_at,
      user: { id: row.user_id, name: row.user_name },
      ...(row.status === 'voided' ? { voided: mapVoided(row) } : {}),
    })),
  };
}

export async function getItemsAggregates(businessId, movementIds, conn = pool) {
  if (movementIds.length === 0) return new Map();

  const placeholders = movementIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT movement_id, COUNT(*) AS items_count, SUM(quantity) AS total_quantity
     FROM movement_items
     WHERE business_id = ? AND movement_id IN (${placeholders})
     GROUP BY movement_id`,
    [businessId, ...movementIds],
  );

  return new Map(
    rows.map((row) => [row.movement_id, { itemsCount: row.items_count, totalQuantity: row.total_quantity }]),
  );
}
