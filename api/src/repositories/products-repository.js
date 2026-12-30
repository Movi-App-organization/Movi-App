import { STOCK_SHORTAGE_CONDITION } from '../utils/stock-shortage.js';
import { pool } from '../config/db.js';
import { wordConditions } from '../utils/search.js';
import { creationVoidedExists } from './movements-repository.js';

const UPDATABLE_COLUMNS = Object.freeze({
  name: 'name',
  categoryId: 'category_id',
  active: 'active',
});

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
  if (ids.length === 0) return [];

  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT id, name, active FROM products WHERE business_id = ? AND id IN (${placeholders}) ORDER BY id FOR UPDATE`,
    [businessId, ...ids],
  );
  return rows.map((row) => ({ id: row.id, name: row.name, active: Boolean(row.active) }));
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

const ESC = "ESCAPE '\\\\'";

// Mismo criterio de palabras que GET /variants (ver utils/search.js), mirando todas las variantes del producto.
const PRODUCT_WORDS = {
  productIdExpr: 'p.id',
  nameExpr: 'p.name',
  codeMatch: `EXISTS (SELECT 1 FROM variants qv WHERE qv.business_id = p.business_id AND qv.product_id = p.id AND qv.code LIKE ? ${ESC})`,
  valueMatch: (cond) => `EXISTS (
    SELECT 1 FROM variants qv
    JOIN variant_values qvv ON qvv.business_id = qv.business_id AND qvv.variant_id = qv.id
    JOIN attribute_values qav ON qav.business_id = qvv.business_id AND qav.id = qvv.attribute_value_id
    WHERE qv.business_id = p.business_id AND qv.product_id = p.id AND ${cond})`,
};

// Una fila por producto con sus agregados de variantes ACTIVAS (cantidad, unidades, rango de precios).
// stock = 'out' deja los productos con al menos una variante activa en 0.
// stock = 'low' deja los productos activos con alguna variante activa en falta (ver
// STOCK_SHORTAGE_CONDITION) y devuelve `shortageCount`, las variantes en falta de todo lo filtrado.
export async function search({ businessId, q, categoryId, active, stock, page, limit }, conn = pool) {
  const conditions = ['p.business_id = ?'];
  const params = [businessId];

  if (q) {
    const words = wordConditions(q, PRODUCT_WORDS);
    conditions.push(...words.conditions);
    params.push(...words.params);
  }
  if (categoryId !== undefined) {
    conditions.push('p.category_id = ?');
    params.push(categoryId);
  }
  if (active !== undefined) {
    conditions.push('p.active = ?');
    params.push(active ? 1 : 0);
  }
  // Las bajas son productos inactivos: un alta anulada también queda inactiva, pero no es una baja.
  if (active === false) {
    conditions.push(`NOT ${creationVoidedExists('p.business_id', 'p.id')}`);
  }

  const low = stock === 'low';
  if (low) conditions.push('p.active = 1');
  const stockCondition = low ? STOCK_SHORTAGE_CONDITION : stock === 'out' ? 'v.stock = 0' : null;
  const having = stockCondition ? `HAVING COALESCE(SUM(${stockCondition}), 0) > 0` : '';
  const base = `
    SELECT p.id, p.category_id, c.name AS category_name, p.name, p.active,
           COUNT(v.id) AS variant_count,
           COALESCE(SUM(v.stock), 0) AS total_stock,
           COALESCE(SUM(v.stock = 0), 0) AS out_of_stock_count,
           MIN(v.price) AS min_price, MAX(v.price) AS max_price
           ${low ? `, COALESCE(SUM(${STOCK_SHORTAGE_CONDITION}), 0) AS shortage_count` : ''}
    FROM products p
    JOIN categories c ON c.business_id = p.business_id AND c.id = p.category_id
    LEFT JOIN variants v ON v.business_id = p.business_id AND v.product_id = p.id AND v.active = 1
    ${low ? 'LEFT JOIN business_settings bs ON bs.business_id = p.business_id' : ''}
    WHERE ${conditions.join(' AND ')}
    GROUP BY p.id, p.category_id, c.name, p.name, p.active
    ${having}`;

  const [countRows] = await conn.query(
    `SELECT COUNT(*) AS total ${low ? ', COALESCE(SUM(t.shortage_count), 0) AS shortage' : ''} FROM (${base}) t`,
    params,
  );
  const total = countRows[0].total;

  const offset = (page - 1) * limit;
  const [rows] = await conn.query(`${base} ORDER BY p.name ASC, p.id ASC LIMIT ? OFFSET ?`, [
    ...params,
    limit,
    offset,
  ]);

  return {
    total,
    ...(low ? { shortageCount: Number(countRows[0].shortage) } : {}),
    items: rows.map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      categoryName: row.category_name,
      name: row.name,
      active: Boolean(row.active),
      variantCount: Number(row.variant_count),
      totalStock: Number(row.total_stock),
      outOfStockCount: Number(row.out_of_stock_count),
      minPrice: row.min_price,
      maxPrice: row.max_price,
    })),
  };
}

// Totales del negocio: solo productos y variantes activos, sin filtros.
export async function totals(businessId, conn = pool) {
  const [[productsRow]] = await conn.query(
    'SELECT COUNT(*) AS products FROM products WHERE business_id = ? AND active = 1',
    [businessId],
  );
  const [[variantsRow]] = await conn.query(
    `SELECT COUNT(v.id) AS variants, COALESCE(SUM(v.stock), 0) AS units
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id AND p.active = 1
     WHERE v.business_id = ? AND v.active = 1`,
    [businessId],
  );
  return {
    products: Number(productsRow.products),
    variants: Number(variantsRow.variants),
    units: Number(variantsRow.units),
  };
}

// Nombre de varios productos en una consulta: Map id -> name.
export async function findNamesByIds(ids, businessId, conn = pool) {
  if (ids.length === 0) return new Map();
  const [rows] = await conn.query(
    `SELECT id, name FROM products WHERE business_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
    [businessId, ...ids],
  );
  return new Map(rows.map((row) => [row.id, row.name]));
}

// Nombres ocupados del negocio, de baja incluidos. No cuentan los productos con el alta anulada: así se
// puede volver a importar después de deshacer.
export async function findTakenNames(businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT p.name FROM products p
     WHERE p.business_id = ? AND p.id NOT IN (
       SELECT CAST(JSON_UNQUOTE(JSON_EXTRACT(m.details, '$.productId')) AS UNSIGNED) FROM movements m
       WHERE m.business_id = ? AND m.type = 'product_create' AND m.status = 'voided'
     )`,
    [businessId, businessId],
  );
  return rows.map((row) => row.name);
}
