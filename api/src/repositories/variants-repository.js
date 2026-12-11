import { pool } from '../config/db.js';

function mapVariantRow(row) {
  return {
    id: row.id,
    productId: row.product_id,
    code: row.code,
    price: row.price,
    stock: row.stock,
    active: Boolean(row.active),
  };
}

export async function findByProductIds(productIds, businessId, conn = pool) {
  if (productIds.length === 0) return [];

  const placeholders = productIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT id, product_id, code, price, stock, active FROM variants
     WHERE business_id = ? AND product_id IN (${placeholders})
     ORDER BY id ASC`,
    [businessId, ...productIds],
  );

  return rows.map(mapVariantRow);
}

// Bloquea las filas en orden de id para evitar deadlocks.
export async function findByIdsForUpdate(ids, businessId, conn) {
  if (ids.length === 0) return [];

  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT id, product_id, code, price, stock, active FROM variants
     WHERE business_id = ? AND id IN (${placeholders})
     ORDER BY id FOR UPDATE`,
    [businessId, ...ids],
  );

  return rows.map(mapVariantRow);
}

// Para vender: bloquea las variantes (en orden de id) y trae precio, stock y si se pueden vender.
export async function findForSaleForUpdate(ids, businessId, conn) {
  if (ids.length === 0) return [];

  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT v.id, v.price, v.stock, v.active, p.active AS product_active
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     WHERE v.business_id = ? AND v.id IN (${placeholders})
     ORDER BY v.id FOR UPDATE`,
    [businessId, ...ids],
  );

  return rows.map((row) => ({
    id: row.id,
    price: row.price,
    stock: row.stock,
    active: Boolean(row.active),
    productActive: Boolean(row.product_active),
  }));
}

export async function findValuesByVariantIds(variantIds, businessId, conn = pool) {
  if (variantIds.length === 0) return [];

  const placeholders = variantIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT vv.variant_id, av.id AS attribute_value_id, av.attribute_id, av.value
     FROM variant_values vv
     JOIN attribute_values av ON av.business_id = vv.business_id AND av.id = vv.attribute_value_id
     WHERE vv.business_id = ? AND vv.variant_id IN (${placeholders})`,
    [businessId, ...variantIds],
  );

  return rows.map((row) => ({
    variantId: row.variant_id,
    attributeValueId: row.attribute_value_id,
    attributeId: row.attribute_id,
    value: row.value,
  }));
}

export async function findByCode(code, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, product_id, code, price, stock, active FROM variants WHERE business_id = ? AND code = ? LIMIT 1',
    [businessId, code],
  );
  const row = rows[0];
  return row ? mapVariantRow(row) : null;
}

export async function existsByCode(code, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT 1 FROM variants WHERE business_id = ? AND code = ? LIMIT 1',
    [businessId, code],
  );
  return rows.length > 0;
}

export async function findByIdsWithProductActive(ids, businessId, conn = pool) {
  if (ids.length === 0) return [];

  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT v.id, v.active, v.product_id, p.active AS product_active
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     WHERE v.business_id = ? AND v.id IN (${placeholders})`,
    [businessId, ...ids],
  );

  return rows.map((row) => ({
    id: row.id,
    active: Boolean(row.active),
    productId: row.product_id,
    productActive: Boolean(row.product_active),
  }));
}

export async function create({ businessId, productId, code, price }, conn) {
  const [result] = await conn.query(
    'INSERT INTO variants (business_id, product_id, code, price, stock) VALUES (?, ?, ?, ?, 0)',
    [businessId, productId, code, price],
  );
  return result.insertId;
}

export async function createValues(businessId, variantId, valueIds, conn) {
  if (valueIds.length === 0) return;

  const rows = valueIds.map((valueId) => [businessId, variantId, valueId]);
  const placeholders = rows.map(() => '(?, ?, ?)').join(', ');
  const params = rows.flat();

  await conn.query(
    `INSERT INTO variant_values (business_id, variant_id, attribute_value_id) VALUES ${placeholders}`,
    params,
  );
}

export async function updatePrice(id, businessId, price, conn) {
  await conn.query('UPDATE variants SET price = ? WHERE id = ? AND business_id = ?', [price, id, businessId]);
}

export async function updateCode(id, businessId, code, conn) {
  await conn.query('UPDATE variants SET code = ? WHERE id = ? AND business_id = ?', [code, id, businessId]);
}

export async function updateActive(id, businessId, active, conn) {
  await conn.query('UPDATE variants SET active = ? WHERE id = ? AND business_id = ?', [
    active ? 1 : 0,
    id,
    businessId,
  ]);
}
