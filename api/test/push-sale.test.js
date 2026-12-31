import assert from 'node:assert/strict';
import { before, after, test, mock } from 'node:test';
import { mockPush, sent, subscription } from './push-env.js';
import { startServer, stopServer, createBusiness, createProduct, createSale, saleBody, voidMovement, restoreMovement, editProduct, request, pool } from './helpers.js';

const { afterCommitSettled } = await import('../src/config/db.js');

before(startServer);
after(stopServer);

// Dos variantes (S y M) a $100, con 10 unidades cada una, y un dispositivo suscripto.
async function setup({ subscribed = true } = {}) {
  const business = await createBusiness();
  if (subscribed) await request(business.admin, 'POST', '/push/subscribe', subscription());
  const product = await createProduct(business);
  mockPush();
  return { business, product, s: product.variants[0].id, m: product.variants[1].id };
}

// Lo enviado desde la última lectura.
async function received() {
  await afterCommitSettled();
  return sent.splice(0).map(({ title, body }) => ({ title, body }));
}

const created = (business, body) => ({ title: `${business.slug}: nueva venta`, body });
const finished = (business, body) => ({ title: `${business.slug}: venta finalizada`, body });
const cash = (amount) => ({ method: 'cash', amount });

async function ok(user, method, path, body, status) {
  const res = await request(user, method, path, body);
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body;
}
const pay = (business, sale, amount) => ok(business.admin, 'POST', `/sales/${sale.id}/payments`, cash(amount), 201);
const deliver = (business, sale, itemIds) => ok(business.admin, 'POST', `/sales/${sale.id}/deliver`, itemIds && { itemIds }, 200);
const giveBack = (business, sale, variantId, extra) =>
  ok(business.admin, 'POST', `/sales/${sale.id}/returns`, { reason: 'Prueba', items: [{ variantId, quantity: 1, damaged: false }], ...extra }, 201);

async function salesCount(business) {
  const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM sales WHERE business_id = ?', [business.id]);
  return Number(row.n);
}

// Hace fallar el COMMIT de la próxima transacción, una sola vez.
function failNextCommit(error) {
  const original = pool.getConnection.bind(pool);
  const spy = mock.method(pool, 'getConnection', async () => {
    const conn = await original();
    spy.mock.restore();
    conn.commit = async () => {
      delete conn.commit;
      throw error;
    };
    return conn;
  });
}

test('venta nueva pendiente: un aviso, contando unidades', async () => {
  const { business, s, m } = await setup();
  await createSale(business, [{ variantId: s, quantity: 2 }, { variantId: m, quantity: 1 }]);
  assert.deepEqual(await received(), [created(business, '$300 · 3 productos · pendiente de cobro')]);
});

test('venta nueva cobrada sin entregar y con cobro parcial: el texto dice qué falta', async () => {
  const { business, s } = await setup();
  await createSale(business, [{ variantId: s, quantity: 1 }], { payments: [cash('100')], delivered: false });
  assert.deepEqual(await received(), [created(business, '$100 · 1 producto · pendiente de entrega')]);
  await createSale(business, [{ variantId: s, quantity: 2 }], { payments: [cash('50')] });
  assert.deepEqual(await received(), [created(business, '$200 · 2 productos · cobro parcial')]);
});

test('venta que nace finalizada: un solo aviso, de finalizada', async () => {
  const { business, s } = await setup();
  await createSale(business, [{ variantId: s, quantity: 3 }], { payments: [cash('300')] });
  assert.deepEqual(await received(), [finished(business, '$300 · 3 productos · finalizada y cobrada')]);
});

test('entregada y pendiente de cobro: el cobro que la completa avisa una vez', async () => {
  const { business, s } = await setup();
  const sale = await createSale(business, [{ variantId: s, quantity: 2 }]);
  await received();
  await pay(business, sale, '50');
  assert.deepEqual(await received(), []); // parcial: no finaliza
  await pay(business, sale, '150');
  assert.deepEqual(await received(), [finished(business, '$200 · 2 productos · finalizada y cobrada')]);
});

test('cobrada y sin entregar: avisa recién con la entrega total', async () => {
  const { business, s, m } = await setup();
  const sale = await createSale(business, [{ variantId: s, quantity: 1 }, { variantId: m, quantity: 1 }], {
    payments: [cash('200')],
    delivered: false,
  });
  await received();
  await deliver(business, sale, [sale.items[0].id]);
  assert.deepEqual(await received(), []);
  await deliver(business, sale);
  assert.deepEqual(await received(), [finished(business, '$200 · 2 productos · finalizada y cobrada')]);
});

test('entregar sin cobrar no avisa', async () => {
  const { business, s } = await setup();
  const sale = await createSale(business, [{ variantId: s, quantity: 1 }], { delivered: false });
  assert.equal((await received()).length, 1);
  await deliver(business, sale);
  assert.deepEqual(await received(), []);
});

test('anular un cobro y editar el producto no avisan', async () => {
  const { business, product, s } = await setup();
  const sale = await createSale(business, [{ variantId: s, quantity: 1 }], { payments: [cash('100')] });
  assert.equal((await received()).length, 1);
  await ok(business.admin, 'POST', `/payments/${sale.payments[0].id}/void`, { reason: 'Prueba' }, 200);
  await editProduct(business, product.id, { name: 'Remera lisa' });
  assert.deepEqual(await received(), []);
});

test('anular y recuperar de la papelera no avisan', async () => {
  const { business, s } = await setup();
  const sale = await createSale(business, [{ variantId: s, quantity: 1 }], { payments: [cash('100')] });
  assert.equal((await received()).length, 1);
  assert.equal((await voidMovement(business.admin, sale.id)).status, 200);
  assert.equal((await restoreMovement(business.admin, sale.id)).status, 200);
  assert.deepEqual(await received(), []);
});

test('devolución con reintegro y cambio sin saldo no avisan', async () => {
  const { business, s, m } = await setup();
  const sale = await createSale(business, [{ variantId: s, quantity: 2 }], { payments: [cash('200')] });
  assert.equal((await received()).length, 1);
  await giveBack(business, sale, s, { resolution: 'refund', refundMethod: 'cash' });
  await giveBack(business, sale, s, { resolution: 'exchange', exchange: { items: [{ variantId: m, quantity: 1 }] } });
  assert.deepEqual(await received(), []);
});

test('venta de un cambio con saldo: no avisa al crearse, sí cuando se cobra', async () => {
  const { business, s, m } = await setup();
  const sale = await createSale(business, [{ variantId: s, quantity: 1 }], { payments: [cash('100')] });
  await received();
  const back = await giveBack(business, sale, s, { resolution: 'exchange', exchange: { items: [{ variantId: m, quantity: 3 }] } });
  assert.deepEqual(await received(), []);
  await pay(business, back.exchangeSale, '200');
  assert.deepEqual(await received(), [finished(business, '$200 · 3 productos · finalizada y cobrada')]);
});

test('si la transacción hace rollback no avisa', async () => {
  const { business, s } = await setup();
  const body = saleBody([{ variantId: s, quantity: 1 }]);
  failNextCommit(new Error('falla simulada'));
  assert.equal((await request(business.admin, 'POST', '/sales', body)).status, 500);
  assert.deepEqual(await received(), []);
  assert.equal(await salesCount(business), 0);
  await ok(business.admin, 'POST', '/sales', body, 201);
  assert.equal((await received()).length, 1);
});

test('el reintento por deadlock no duplica el aviso', async () => {
  const { business, s } = await setup();
  failNextCommit(Object.assign(new Error('Deadlock found'), { code: 'ER_LOCK_DEADLOCK', errno: 1213 }));
  await createSale(business, [{ variantId: s, quantity: 1 }]);
  assert.equal((await received()).length, 1);
  assert.equal(await salesCount(business), 1);
});

test('sin suscripciones o si el envío falla, la venta se guarda igual', async () => {
  const none = await setup({ subscribed: false });
  await createSale(none.business, [{ variantId: none.s, quantity: 1 }]);
  assert.deepEqual(await received(), []);

  const { business, s } = await setup();
  let attempts = 0;
  mockPush(() => {
    attempts += 1;
    return 500;
  });
  await createSale(business, [{ variantId: s, quantity: 1 }]);
  await afterCommitSettled();
  assert.equal(attempts, 1);
  assert.equal(await salesCount(business), 1);
});
