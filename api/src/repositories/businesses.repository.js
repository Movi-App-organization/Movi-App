import { pool } from '../config/db.js';

export async function findBySlug(slug, conn = pool) {
  const [rows] = await conn.query('SELECT id, slug, name FROM businesses WHERE slug = ? LIMIT 1', [slug]);
  return rows[0] ?? null;
}

export async function findById(id, conn = pool) {
  const [rows] = await conn.query('SELECT id, slug, name FROM businesses WHERE id = ? LIMIT 1', [id]);
  return rows[0] ?? null;
}

export async function create({ slug, name }, conn = pool) {
  const [result] = await conn.query('INSERT INTO businesses (slug, name) VALUES (?, ?)', [slug, name]);
  return result.insertId;
}
