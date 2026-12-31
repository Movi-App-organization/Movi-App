import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { mockPush, sent, subscription } from './push-env.js';
import { startServer, stopServer, createBusiness, createProduct, createSale, stockMovement, voidMovement, lastMovementId, request, pool } from './helpers.js';

const { afterCommitSettled } = await import('../src/config/db.js');

before(startServer);
after(stopServer);

// Dos variantes (S y M) con 10 unidades cada una. Sin `threshold` no hay fila de configuración.
async function setup(threshold) {
  const business = await createBusiness();
  if (threshold !== undefined) {
    await request(business.admin, 'PUT', '/business-settings', { lowStockThreshold: threshold, suggestedMarkup: 0 });
  }
  await request(business.admin, 'POST', '/push/subscribe', subscription());
  const product = await createProduct(business);
  mockPush();
  return { business, product, s: product.variants[0].id, m: product.variants[1].id };
}

// Lo enviado desde la última lectura, sin los avisos de venta (se prueban en push-sale.test.js).
async function received() {
  await afterCommitSettled();
  return sent
    .splice(0)
    .filter(({ title }) => !/: (nueva venta|venta finalizada)$/.test(title))
    .map(({ title, body }) => ({ title, body }));
}

const low = (business, body) => ({ title: `${business.slug}: stock bajo`, body });
const out = (business, body) => ({ title: `${business.slug}: sin stock`, body });
const sell = (business, variantId, quantity) => createSale(business, [{ variantId, quantity }]);
const stockOut = (business, variantId, quantity) => stockMovement(business, 'stock-out', [{ variantId, quantity }]);
const stockIn = (business, variantId, quantity) => stockMovement(business, 'stock-in', [{ variantId, quantity }]);

test('cruza el umbral: un aviso con "quedan N"', async () => {
  const { business, s } = await setup(3);
  await sell(business, s, 6);
  assert.deepEqual(await received(), []);
  await sell(business, s, 1);
  assert.deepEqual(await received(), [low(business, 'Remera · S: quedan 3')]);
});

test('ya estaba bajo: no avisa al seguir bajando ni al llegar a 0', async () => {
  const { business, s } = await setup(3);
  await sell(business, s, 7);
  await received();
  await sell(business, s, 2);
  await sell(business, s, 1);
  assert.deepEqual(await received(), []);
});

test('de arriba del umbral directo a 0: un solo aviso de stock bajo', async () => {
  const { business, s } = await setup(3);
  await stockOut(business, s, 10);
  assert.deepEqual(await received(), [low(business, 'Remera · S: sin stock')]);
});

test('si el stock sube no avisa, con umbral o sin él', async () => {
  for (const threshold of [3, 0]) {
    const { business, s } = await setup(threshold);
    await pool.query('UPDATE variants SET stock = 0 WHERE business_id = ? AND id = ?', [business.id, s]);
    await stockIn(business, s, 1); // sigue por debajo
    await stockIn(business, s, 20); // pasa el umbral hacia arriba
    assert.deepEqual(await received(), []);
  }
});

test('umbral apagado: avisa solo al llegar a 0, con "sin stock"', async () => {
  for (const threshold of [undefined, 0]) {
    const { business, s } = await setup(threshold);
    await stockOut(business, s, 9);
    assert.deepEqual(await received(), []);
    await stockOut(business, s, 1);
    assert.deepEqual(await received(), [out(business, 'Remera · S')]);
  }
});

test('variante que queda inactiva en la misma operación: no avisa', async () => {
  for (const threshold of [3, 0]) {
    const { business, product, s } = await setup(threshold);
    const res = await request(business.admin, 'PATCH', `/products/${product.id}`, {
      reason: 'Baja de prueba',
      variants: { update: [{ id: s, active: false, stockAdjustment: -10 }] },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(await received(), []);
  }
});

test('producto que queda inactivo en la misma operación: no avisa', async () => {
  const { business, product, s, m } = await setup(3);
  const res = await request(business.admin, 'PATCH', `/products/${product.id}`, {
    reason: 'Baja de prueba',
    active: false,
    variants: { update: [{ id: s, stockAdjustment: -10 }, { id: m, stockAdjustment: -10 }] },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(await received(), []);
});

test('un aviso por cada variante que cruza', async () => {
  const { business, s, m } = await setup(3);
  await createSale(business, [{ variantId: s, quantity: 8 }, { variantId: m, quantity: 9 }]);
  assert.deepEqual(await received(), [low(business, 'Remera · S: quedan 2'), low(business, 'Remera · M: queda 1')]);
});

test('anular un ingreso baja el stock y avisa si cruza', async () => {
  const { business, s } = await setup(10);
  await stockIn(business, s, 5);
  const id = await lastMovementId(business, 'stock_in');
  assert.deepEqual(await received(), []);
  assert.equal((await voidMovement(business.admin, id)).status, 200);
  assert.deepEqual(await received(), [low(business, 'Remera · S: quedan 10')]);
});

test('un cambio con neto cero no avisa', async () => {
  const { business, s } = await setup(5);
  const sale = await createSale(business, [{ variantId: s, quantity: 5 }], { payments: [{ method: 'cash', amount: '500' }] });
  await received();
  const res = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
    reason: 'Cambio de prueba',
    items: [{ variantId: s, quantity: 1, damaged: false }],
    resolution: 'exchange',
    exchange: { items: [{ variantId: s, quantity: 1 }] },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(await received(), []);
});

test('si el push falla, la venta se guarda igual', async () => {
  const { business, s } = await setup(3);
  mockPush(() => 500);
  await sell(business, s, 8);
  await afterCommitSettled();
  const [[row]] = await pool.query('SELECT stock FROM variants WHERE id = ?', [s]);
  assert.equal(row.stock, 2);
});

test('una operación que falla no avisa', async () => {
  const { business, s, m } = await setup(3);
  const res = await request(business.admin, 'POST', '/movements/stock-out', {
    reason: 'Sin stock suficiente',
    items: [{ variantId: s, quantity: 8 }, { variantId: m, quantity: 99 }],
  });
  assert.equal(res.status, 409);
  assert.deepEqual(await received(), []);
});
