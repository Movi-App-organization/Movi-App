import { pool } from '../config/db.js';

export async function findByEmail(email, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, email, password_hash, name, active FROM users WHERE email = ? LIMIT 1',
    [email],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    name: row.name,
    active: Boolean(row.active),
  };
}

export async function findById(id, conn = pool) {
  const [rows] = await conn.query('SELECT id, email, name, active FROM users WHERE id = ? LIMIT 1', [id]);
  const row = rows[0];
  if (!row) return null;

  return { id: row.id, email: row.email, name: row.name, active: Boolean(row.active) };
}

export async function findMembership(userId, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT role FROM user_businesses WHERE user_id = ? AND business_id = ? LIMIT 1',
    [userId, businessId],
  );
  const row = rows[0];
  return row ? { role: row.role } : null;
}

export async function create({ email, passwordHash, name }, conn = pool) {
  const [result] = await conn.query(
    'INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)',
    [email, passwordHash, name],
  );
  return result.insertId;
}

export async function addMembership(userId, businessId, role, conn = pool) {
  await conn.query(
    'INSERT INTO user_businesses (user_id, business_id, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role = VALUES(role)',
    [userId, businessId, role],
  );
}

// Usuarios del negocio (activos o no: pueden figurar en movimientos viejos), por nombre.
export async function findByBusiness(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT u.id, u.name
     FROM users u
     JOIN user_businesses ub ON ub.user_id = u.id
     WHERE ub.business_id = ?
     ORDER BY u.name ASC, u.id ASC`,
    [businessId],
  );
  return rows.map((row) => ({ id: row.id, name: row.name }));
}
