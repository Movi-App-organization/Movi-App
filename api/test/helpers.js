import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';

// Protección: los tests escriben datos, así que solo corren contra una base de test.
if (!process.env.DB_NAME?.endsWith('_test')) {
  throw new Error(`DB_NAME tiene que terminar en "_test" (actual: "${process.env.DB_NAME ?? ''}")`);
}

// Import dinámico: la app no se carga (ni abre la base) antes de pasar el chequeo de arriba.
const { default: app } = await import('../src/app.js');
const { pool, closePool } = await import('../src/config/db.js');
const { env } = await import('../src/config/env.js');
const { default: jwt } = await import('jsonwebtoken');

export { pool };

let server;
let baseUrl;

export async function startServer() {
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
}

export async function stopServer() {
  await new Promise((resolve) => server.close(resolve));
  await closePool();
}

async function insert(sql, params) {
  const [result] = await pool.query(sql, params);
  return result.insertId;
}

async function createUser(businessId, role) {
  const userId = await insert('INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)', [
    `${role}-${randomUUID()}@test.local`,
    'sin-login',
    role,
  ]);
  await insert('INSERT INTO user_businesses (user_id, business_id, role) VALUES (?, ?, ?)', [userId, businessId, role]);
  return { id: userId, token: jwt.sign({ sub: userId, businessId, role }, env.JWT_SECRET, { expiresIn: '1h' }) };
}

// Cada negocio de prueba es independiente, así los tests no comparten datos.
export async function createBusiness() {
  const slug = `test-${randomUUID().slice(0, 8)}`;
  const id = await insert('INSERT INTO businesses (slug, name) VALUES (?, ?)', [slug, slug]);

  const categoryIds = [];
  for (const name of ['Remeras', 'Buzos']) {
    categoryIds.push(await insert('INSERT INTO categories (business_id, name) VALUES (?, ?)', [id, name]));
  }

  const attributeId = await insert('INSERT INTO attributes (business_id, name) VALUES (?, ?)', [id, 'Talle']);
  const valueIds = [];
  for (const value of ['S', 'M', 'L']) {
    valueIds.push(
      await insert('INSERT INTO attribute_values (business_id, attribute_id, value) VALUES (?, ?, ?)', [
        id,
        attributeId,
        value,
      ]),
    );
  }

  return { id, slug, categoryIds, valueIds, admin: await createUser(id, 'admin'), seller: await createUser(id, 'seller') };
}

// Request sin usuario de prueba: para login y para probar tokens a mano. `token` es opcional.
export async function rawRequest(method, path, body, token) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

// Usuario que sí puede iniciar sesión (con hash real). La contraseña se genera por test.
export async function createLoginUser({ memberships, active = true, name = 'Usuario de prueba' }) {
  const password = randomUUID();
  const email = `login-${randomUUID()}@test.local`;
  const userId = await insert('INSERT INTO users (email, password_hash, name, active) VALUES (?, ?, ?, ?)', [
    email,
    await bcrypt.hash(password, 4),
    name,
    active,
  ]);
  for (const { business, role } of memberships) {
    await insert('INSERT INTO user_businesses (user_id, business_id, role) VALUES (?, ?, ?)', [userId, business.id, role]);
  }
  return { id: userId, email, password };
}

// Token firmado con el secreto de test; `claims` pisa o agrega (por ejemplo `exp`).
export function signToken(payload, options = { expiresIn: '1h' }, secret = env.JWT_SECRET) {
  return jwt.sign(payload, secret, options);
}

export async function request(user, method, path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${user.token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}

// Respuesta sin interpretar (para los CSV): cabeceras y texto tal cual, con el BOM.
export async function rawResponse(user, path, headers = {}) {
  const response = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${user.token}`, ...headers } });
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, text };
}

// El alta nace sin stock: para los tests se pone directo en la base (un ingreso sumaría un movimiento
// y cambiaría lo que prueban). `quantities` va en el orden de las variantes. Devuelve el mismo objeto
// del alta, con el stock ya puesto.
export async function loadStock(business, created, quantities) {
  for (const [index, variant] of created.variants.entries()) {
    await pool.query('UPDATE variants SET stock = ? WHERE business_id = ? AND id = ?', [
      quantities[index],
      business.id,
      variant.id,
    ]);
  }
  const current = await getProduct(business, created.id);
  return Object.fromEntries(
    Object.keys(created).map((key) => [key, key === 'movement' ? created.movement : current[key]]),
  );
}

// Producto con dos variantes (talles S y M), 10 unidades cada una.
export async function createProduct(business) {
  const res = await request(business.admin, 'POST', '/products', {
    name: 'Remera',
    categoryId: business.categoryIds[0],
    variants: business.valueIds.slice(0, 2).map((valueId) => ({ valueIds: [valueId], price: '100.00', cost: '50' })),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return loadStock(business, res.body, [10, 10]);
}

export async function getProduct(business, productId) {
  const res = await request(business.admin, 'GET', `/products/${productId}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

export async function stockMovement(business, kind, items) {
  // El ingreso exige costo: si el test no lo manda, va el mismo del alta (no cambia nada).
  const lines = kind === 'stock-in' ? items.map((item) => ({ unitCost: '50', ...item })) : items;
  const res = await request(business.admin, 'POST', `/movements/${kind}`, { reason: 'Movimiento de prueba', items: lines });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

export async function lastMovementId(business, type) {
  const [rows] = await pool.query('SELECT MAX(id) AS id FROM movements WHERE business_id = ? AND type = ?', [
    business.id,
    type,
  ]);
  return rows[0].id;
}

// Edita el producto y devuelve el id del movimiento product_edit generado.
export async function editProduct(business, productId, changes) {
  const res = await request(business.admin, 'PATCH', `/products/${productId}`, { reason: 'Edición de prueba', ...changes });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return lastMovementId(business, 'product_edit');
}

export function voidMovement(user, movementId, body = { reason: 'Cargado por error' }) {
  return request(user, 'POST', `/movements/${movementId}/void`, body);
}

export function restoreMovement(user, movementId, body) {
  return request(user, 'POST', `/movements/${movementId}/restore`, body);
}

export const CUSTOMER = { customerName: 'Juana Pérez', customerPhone: '+54 9 11 5555-1234' };

// Body de venta con cliente cargado; `extra` pisa o agrega campos.
export function saleBody(items, extra = {}) {
  return { items, ...CUSTOMER, ...extra };
}

export async function createSale(business, items, extra) {
  const res = await request(business.admin, 'POST', '/sales', saleBody(items, extra));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

export async function getSale(business, saleId) {
  const res = await request(business.admin, 'GET', `/sales/${saleId}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

// Todavía no se puede anular una venta por la API: se marca el movimiento directo en la base.
export async function forceVoidSale(business, saleId) {
  await pool.query(
    `UPDATE movements SET status = 'voided', voided_at = CURRENT_TIMESTAMP, voided_by = ?, void_reason = 'Prueba'
     WHERE business_id = ? AND id = ?`,
    [business.admin.id, business.id, saleId],
  );
}
