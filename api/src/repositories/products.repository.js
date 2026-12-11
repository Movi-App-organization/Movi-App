import { pool } from '../config/db.js';

const UPDATABLE_COLUMNS = Object.freeze({
  name: 'name',
  categoryId: 'category_id',
  active: 'active',
});

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export async function create({ businessId, categoryId, name }, conn = pool) {
  const [result] = await conn.query(
    'INSERT INTO products (business_id, category_id, name) VALUES (?, ?, ?)',
    [businessId, categoryId, name],
  );
  return result.insertId;
}

export async function findById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, category_id, name, active FROM products WHERE id = ? AND business_id = ? LIMIT 1',
    [id, businessId],
  );
  const row = rows[0];
  if (!row) return null;

  return { id: row.id, categoryId: row.category_id, name: row.name, active: Boolean(row.active) };
}

export async function findByIdForUpdate(id, businessId, conn) {
  const [rows] = await conn.query(
    'SELECT id, category_id, name, active FROM products WHERE id = ? AND business_id = ? LIMIT 1 FOR UPDATE',
    [id, businessId],
  );
  const row = rows[0];
  if (!row) return null;

  return { id: row.id, categoryId: row.category_id, name: row.name, active: Boolean(row.active) };
}

// Bloquea las filas en orden de id para evitar deadlocks.
export async function findByIdsForUpdate(ids, businessId, conn) {
  if (ids.length === 0) return;

  const placeholders = ids.map(() => '?').join(',');
  await conn.query(
    `SELECT id FROM products WHERE business_id = ? AND id IN (${placeholders}) ORDER BY id FOR UPDATE`,
    [businessId, ...ids],
  );
}

export async function updateFields(id, businessId, fields, conn = pool) {
  const entries = Object.entries(fields);
  if (entries.length === 0) return;

  const assignments = [];
  const params = [];

  for (const [key, value] of entries) {
    const column = UPDATABLE_COLUMNS[key];
    if (!column) {
      throw new Error(`products.repository.updateFields: columna no permitida "${key}"`);
    }
    assignments.push(`${column} = ?`);
    params.push(key === 'active' ? (value ? 1 : 0) : value);
  }

  params.push(id, businessId);
  await conn.query(`UPDATE products SET ${assignments.join(', ')} WHERE id = ? AND business_id = ?`, params);
}

export async function search({ businessId, q, categoryId, active, page, limit }, conn = pool) {
  const conditions = ['p.business_id = ?'];
  const params = [businessId];
  let needsVariantJoin = false;

  if (q) {
    needsVariantJoin = true;
    const escaped = escapeLike(q);
    conditions.push("(p.name LIKE ? ESCAPE '\\\\' OR v.code LIKE ? ESCAPE '\\\\')");
    params.push(`%${escaped}%`, `${escaped}%`);
  }
  if (categoryId !== undefined) {
    conditions.push('p.category_id = ?');
    params.push(categoryId);
  }
  if (active !== undefined) {
    conditions.push('p.active = ?');
    params.push(active ? 1 : 0);
  }

  const join = needsVariantJoin
    ? 'LEFT JOIN variants v ON v.business_id = p.business_id AND v.product_id = p.id'
    : '';
  const where = conditions.join(' AND ');

  const [countRows] = await conn.query(
    `SELECT COUNT(DISTINCT p.id) AS total FROM products p ${join} WHERE ${where}`,
    params,
  );
  const total = countRows[0].total;

  const offset = (page - 1) * limit;
  const [rows] = await conn.query(
    `SELECT DISTINCT p.id, p.category_id, p.name, p.active
     FROM products p ${join}
     WHERE ${where}
     ORDER BY p.name ASC, p.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  return {
    total,
    items: rows.map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      name: row.name,
      active: Boolean(row.active),
    })),
  };
}
