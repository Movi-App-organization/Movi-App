import { pool } from '../config/db.js';

export async function findAllByBusiness(businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, name FROM categories WHERE business_id = ? ORDER BY name ASC',
    [businessId],
  );
  return rows;
}

export async function findById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, name FROM categories WHERE id = ? AND business_id = ? LIMIT 1',
    [id, businessId],
  );
  return rows[0] ?? null;
}

export async function create({ businessId, name }, conn = pool) {
  const [result] = await conn.query('INSERT INTO categories (business_id, name) VALUES (?, ?)', [
    businessId,
    name,
  ]);
  return result.insertId;
}

export async function update(id, businessId, name, conn = pool) {
  await conn.query('UPDATE categories SET name = ? WHERE id = ? AND business_id = ?', [
    name,
    id,
    businessId,
  ]);
}

// Sin distinguir mayúsculas ni tildes: lo resuelve la colación utf8mb4_unicode_ci.
export async function findByName(name, businessId, conn = pool) {
  const [rows] = await conn.query('SELECT id, name FROM categories WHERE business_id = ? AND name = ? LIMIT 1', [
    businessId,
    name,
  ]);
  return rows[0] ?? null;
}
