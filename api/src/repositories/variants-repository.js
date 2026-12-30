import { STOCK_SHORTAGE_CONDITION } from '../utils/stock-shortage.js';
import { pool } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { exactValueScore, wordConditions } from '../utils/search.js';

function mapVariantRow(row) {
  return {
    id: row.id,
    productId: row.product_id,
    code: row.code,
    price: row.price,
    cost: row.cost,
    stock: row.stock,
    active: Boolean(row.active),
  };
}

// Variantes activas en falta (misma regla que Inicio y el filtro stock=low), la de menor stock primero.
export async function findShortageByProductIds(productIds, businessId, conn = pool) {
  if (productIds.length === 0) return [];

  const placeholders = productIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT v.id, v.product_id, v.stock FROM variants v
     LEFT JOIN business_settings bs ON bs.business_id = v.business_id
     WHERE v.business_id = ? AND v.product_id IN (${placeholders}) AND v.active = 1
       AND ${STOCK_SHORTAGE_CONDITION}
     ORDER BY v.stock ASC, v.id ASC`,
    [businessId, ...productIds],
  );
  return rows.map((row) => ({ id: row.id, productId: row.product_id, stock: row.stock }));
}

export async function findByProductIds(productIds, businessId, conn = pool) {
  if (productIds.length === 0) return [];

  const placeholders = productIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT id, product_id, code, price, cost, stock, active FROM variants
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
    `SELECT id, product_id, code, price, cost, stock, active FROM variants
     WHERE business_id = ? AND id IN (${placeholders})
     ORDER BY id FOR UPDATE`,
    [businessId, ...ids],
  );

  return rows.map(mapVariantRow);
}

// Para vender o devolver: bloquea PRIMERO los productos y DESPUÉS las variantes, siempre en orden
// de id. Es el mismo orden que usa editar un producto (producto -> variantes) y anular/recuperar,
// y evita el deadlock entre una venta y una edición concurrentes del mismo producto.
//
// - Los productos se bloquean en modo compartido (LOCK IN SHARE MODE): dos ventas del mismo producto no se
//   esperan entre sí ahí; solo se serializan por las variantes, como antes. Editar pide el bloqueo
//   exclusivo, así que espera a que terminen las ventas en curso.
// - La primera lectura (qué productos tocan estas variantes) no bloquea y solo sirve para decidir
//   qué bloquear: precio, stock y active salen de las lecturas con bloqueo, nunca de esa.
export async function findForSaleForUpdate(ids, businessId, conn) {
  if (ids.length === 0) return [];

  const placeholders = ids.map(() => '?').join(',');
  const [refs] = await conn.query(
    `SELECT DISTINCT product_id FROM variants WHERE business_id = ? AND id IN (${placeholders})`,
    [businessId, ...ids],
  );
  const productIds = refs.map((row) => row.product_id).sort((a, b) => a - b);
  if (productIds.length === 0) return [];

  const productPlaceholders = productIds.map(() => '?').join(',');
  const [products] = await conn.query(
    `SELECT id, active FROM products
     WHERE business_id = ? AND id IN (${productPlaceholders})
     ORDER BY id LOCK IN SHARE MODE`,
    [businessId, ...productIds],
  );
  const productActive = new Map(products.map((row) => [row.id, Boolean(row.active)]));

  const [rows] = await conn.query(
    `SELECT id, product_id, price, stock, active
     FROM variants
     WHERE business_id = ? AND id IN (${placeholders})
     ORDER BY id FOR UPDATE`,
    [businessId, ...ids],
  );

  // Una variante no cambia de producto, pero si lo hiciera tendríamos bloqueos en otro orden: se corta.
  if (rows.some((row) => !productActive.has(row.product_id))) {
    throw AppError.conflict('La operación chocó con otra en curso, reintentá', 'LOCK_CONFLICT');
  }

  return rows.map((row) => ({
    id: row.id,
    price: row.price,
    stock: row.stock,
    active: Boolean(row.active),
    productActive: productActive.get(row.product_id),
  }));
}

// Stock físico actual: Map variantId -> stock.
export async function findStocks(variantIds, businessId, conn = pool) {
  if (variantIds.length === 0) return new Map();

  const [rows] = await conn.query(
    `SELECT id, stock FROM variants WHERE business_id = ? AND id IN (${variantIds.map(() => '?').join(',')})`,
    [businessId, ...variantIds],
  );
  return new Map(rows.map((row) => [row.id, row.stock]));
}

// Unidades encargadas y sin entregar en ventas activas: Map variantId -> cantidad (sin encargos, no está).
// No bloquea. Para vender, leerla con las variantes ya bloqueadas: ve lo último confirmado (READ COMMITTED).
export async function findReservedUnits(variantIds, businessId, conn = pool) {
  if (variantIds.length === 0) return new Map();

  const [rows] = await conn.query(
    `SELECT mi.variant_id, SUM(mi.quantity) AS reserved
     FROM movement_items mi
     JOIN movements m ON m.business_id = mi.business_id AND m.id = mi.movement_id
     WHERE mi.business_id = ? AND mi.is_backorder = 1 AND mi.is_delivered = 0
       AND mi.variant_id IN (${variantIds.map(() => '?').join(',')})
       AND m.type = 'sale' AND m.status = 'active'
     GROUP BY mi.variant_id`,
    [businessId, ...variantIds],
  );
  return new Map(rows.map((row) => [row.variant_id, Number(row.reserved)]));
}

export async function findValuesByVariantIds(variantIds, businessId, conn = pool) {
  if (variantIds.length === 0) return [];

  const placeholders = variantIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT vv.variant_id, av.id AS attribute_value_id, av.attribute_id, a.name AS attribute_name, av.value
     FROM variant_values vv
     JOIN attribute_values av ON av.business_id = vv.business_id AND av.id = vv.attribute_value_id
     JOIN attributes a ON a.business_id = av.business_id AND a.id = av.attribute_id
     WHERE vv.business_id = ? AND vv.variant_id IN (${placeholders})`,
    [businessId, ...variantIds],
  );

  return rows.map((row) => ({
    variantId: row.variant_id,
    attributeValueId: row.attribute_value_id,
    attributeId: row.attribute_id,
    attributeName: row.attribute_name,
    value: row.value,
  }));
}

// Nombre para mostrar de cada variante: "Producto · S · Negro" (solo "Producto" si no tiene valores).
// Lectura sin bloqueo: no altera el orden de bloqueos de quien la llama.
export async function findDisplayNames(variantIds, businessId, conn = pool) {
  const names = new Map();
  if (variantIds.length === 0) return names;

  const placeholders = variantIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT v.id, p.name
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     WHERE v.business_id = ? AND v.id IN (${placeholders})`,
    [businessId, ...variantIds],
  );
  for (const row of rows) names.set(row.id, row.name);

  const values = await findValuesByVariantIds([...names.keys()], businessId, conn);
  values.sort((a, b) => a.attributeId - b.attributeId || a.attributeValueId - b.attributeValueId);
  for (const { variantId, value } of values) {
    names.set(variantId, `${names.get(variantId)} · ${value}`);
  }

  return names;
}

export async function findByCode(code, businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT id, product_id, code, price, cost, stock, active FROM variants WHERE business_id = ? AND code = ? LIMIT 1',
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

export async function create({ businessId, productId, code, price, cost }, conn) {
  const [result] = await conn.query(
    'INSERT INTO variants (business_id, product_id, code, price, cost, stock) VALUES (?, ?, ?, ?, ?, 0)',
    [businessId, productId, code, price, cost],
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

export async function updateCost(id, businessId, cost, conn) {
  await conn.query('UPDATE variants SET cost = ? WHERE id = ? AND business_id = ?', [cost, id, businessId]);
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

const ESC = "ESCAPE '\\\\'";

// Buscador de variantes vendibles: activas, de productos activos, con o sin stock.
// Mismo criterio de palabras que GET /products (utils/search.js). El código exacto va primero.
export async function search(businessId, { q, limit }, conn = pool) {
  const words = wordConditions(q, {
    productIdExpr: 'p.id',
    nameExpr: 'p.name',
    codeMatch: `v.code LIKE ? ${ESC}`,
    valueMatch: (cond) => `EXISTS (
      SELECT 1 FROM variant_values qvv
      JOIN attribute_values qav ON qav.business_id = qvv.business_id AND qav.id = qvv.attribute_value_id
      WHERE qvv.business_id = v.business_id AND qvv.variant_id = v.id AND ${cond})`,
  });
  // Primero el código exacto; después las variantes con un valor exactamente igual a alguna palabra
  // ("remera m": el talle M antes que los demás); después por nombre.
  const exact = exactValueScore(
    q,
    `EXISTS (
      SELECT 1 FROM variant_values evv
      JOIN attribute_values eav ON eav.business_id = evv.business_id AND eav.id = evv.attribute_value_id
      WHERE evv.business_id = v.business_id AND evv.variant_id = v.id AND eav.value = ?)`,
  );

  const [rows] = await conn.query(
    `SELECT v.id, v.product_id, p.name AS product_name, v.code, v.price, v.cost, v.stock
     FROM variants v
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     WHERE v.business_id = ? AND v.active = 1 AND p.active = 1 AND ${words.conditions.join(' AND ')}
     ORDER BY (v.code = ?) DESC, ${exact.expr} DESC, p.name ASC, v.id ASC
     LIMIT ?`,
    [businessId, ...words.params, q.trim(), ...exact.params, limit],
  );

  return rows.map((row) => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    code: row.code,
    price: row.price,
    cost: row.cost,
    stock: row.stock,
  }));
}
