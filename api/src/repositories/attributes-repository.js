import { pool } from '../config/db.js';

function groupValues(valueRows) {
  const byAttributeId = new Map();
  for (const row of valueRows) {
    const list = byAttributeId.get(row.attribute_id) ?? [];
    list.push({ id: row.id, value: row.value });
    byAttributeId.set(row.attribute_id, list);
  }
  return byAttributeId;
}

export async function findAllByBusiness(businessId, conn = pool) {
  const [attributeRows] = await conn.query(
    'SELECT id, name FROM attributes WHERE business_id = ? ORDER BY name ASC',
    [businessId],
  );
  const [valueRows] = await conn.query(
    'SELECT id, attribute_id, value FROM attribute_values WHERE business_id = ? ORDER BY value ASC',
    [businessId],
  );

  const valuesByAttributeId = groupValues(valueRows);

  return attributeRows.map((attribute) => ({
    id: attribute.id,
    name: attribute.name,
    values: valuesByAttributeId.get(attribute.id) ?? [],
  }));
}

export async function findById(id, businessId, conn = pool) {
  const [attributeRows] = await conn.query(
    'SELECT id, name FROM attributes WHERE id = ? AND business_id = ? LIMIT 1',
    [id, businessId],
  );
  const attribute = attributeRows[0];
  if (!attribute) return null;

  const [valueRows] = await conn.query(
    'SELECT id, value FROM attribute_values WHERE attribute_id = ? AND business_id = ? ORDER BY value ASC',
    [id, businessId],
  );

  return { id: attribute.id, name: attribute.name, values: valueRows };
}

export async function create({ businessId, name }, conn = pool) {
  const [result] = await conn.query('INSERT INTO attributes (business_id, name) VALUES (?, ?)', [
    businessId,
    name,
  ]);
  return result.insertId;
}

export async function update(id, businessId, name, conn = pool) {
  await conn.query('UPDATE attributes SET name = ? WHERE id = ? AND business_id = ?', [
    name,
    id,
    businessId,
  ]);
}

export async function createValue({ businessId, attributeId, value }, conn = pool) {
  const [result] = await conn.query(
    'INSERT INTO attribute_values (business_id, attribute_id, value) VALUES (?, ?, ?)',
    [businessId, attributeId, value],
  );
  return result.insertId;
}

export async function findValueById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, attribute_id, value FROM attribute_values WHERE id = ? AND business_id = ? LIMIT 1',
    [id, businessId],
  );
  const row = rows[0];
  if (!row) return null;

  return { id: row.id, attributeId: row.attribute_id, value: row.value };
}

export async function updateValue(id, businessId, value, conn = pool) {
  await conn.query('UPDATE attribute_values SET value = ? WHERE id = ? AND business_id = ?', [
    value,
    id,
    businessId,
  ]);
}

export async function findValuesByIds(ids, businessId, conn = pool) {
  if (ids.length === 0) return [];

  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT id, attribute_id, value FROM attribute_values WHERE business_id = ? AND id IN (${placeholders})`,
    [businessId, ...ids],
  );

  return rows.map((row) => ({ id: row.id, attributeId: row.attribute_id, value: row.value }));
}

// Busca por nombre sin distinguir mayúsculas ni tildes: lo resuelve la colación utf8mb4_unicode_ci.
export async function findByName(name, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, name FROM attributes WHERE business_id = ? AND name = ? LIMIT 1',
    [businessId, name],
  );
  return rows[0] ?? null;
}

// Devuelve el id del atributo, creándolo si no existe. Si otra transacción lo crea al mismo tiempo,
// ON DUPLICATE KEY devuelve el id existente en lugar de fallar.
export async function findOrCreateByName({ businessId, name }, conn) {
  const existing = await findByName(name, businessId, conn);
  if (existing) return existing.id;

  const [result] = await conn.query(
    `INSERT INTO attributes (business_id, name) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
    [businessId, name],
  );
  return result.insertId;
}

export async function findOrCreateValue({ businessId, attributeId, value }, conn) {
  const [rows] = await conn.query(
    'SELECT id FROM attribute_values WHERE business_id = ? AND attribute_id = ? AND value = ? LIMIT 1',
    [businessId, attributeId, value],
  );
  if (rows[0]) return rows[0].id;

  const [result] = await conn.query(
    `INSERT INTO attribute_values (business_id, attribute_id, value) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
    [businessId, attributeId, value],
  );
  return result.insertId;
}
