import assert from 'node:assert/strict';
import { before, after, mock, test } from 'node:test';
import webpush from 'web-push';
import { mockPush, sent, subscription } from './push-env.js';
import { startServer, stopServer, createBusiness, request, pool } from './helpers.js';

const { sendToAdmins } = await import('../src/services/push-sender.js');

before(startServer);
after(stopServer);

const MESSAGE = { title: 'T', body: 'B' };

async function subscribe(user) {
  const sub = subscription();
  assert.equal((await request(user, 'POST', '/push/subscribe', sub)).status, 204);
  return sub;
}

async function subscribed() {
  const business = await createBusiness();
  return { business, sub: await subscribe(business.admin) };
}

const endpoints = async (businessId) => {
  const [rows] = await pool.query('SELECT endpoint FROM push_subscriptions WHERE business_id = ? ORDER BY id', [businessId]);
  return rows.map((row) => row.endpoint);
};

test('envía a todos los dispositivos de los admin del negocio pedido, y solo a esos', async () => {
  const { business, sub } = await subscribed();
  const second = await subscribe(business.admin);
  await subscribed();
  mockPush();
  assert.equal(await sendToAdmins(business.id, MESSAGE), 2);
  assert.deepEqual(
    sent.map((message) => message.endpoint).sort(),
    [sub.endpoint, second.endpoint].sort(),
  );
  assert.deepEqual(sent[0], { endpoint: sent[0].endpoint, ...MESSAGE });
});

test('no envía a un usuario que dejó de ser admin', async () => {
  const { business } = await subscribed();
  await pool.query("UPDATE user_businesses SET role = 'seller' WHERE business_id = ? AND user_id = ?", [
    business.id,
    business.admin.id,
  ]);
  mockPush();
  assert.equal(await sendToAdmins(business.id, MESSAGE), 0);
  assert.equal(sent.length, 0);
});

test('no envía a un admin inactivo', async () => {
  const { business } = await subscribed();
  await pool.query('UPDATE users SET active = 0 WHERE id = ?', [business.admin.id]);
  mockPush();
  assert.equal(await sendToAdmins(business.id, MESSAGE), 0);
  assert.equal(sent.length, 0);
});

for (const status of [404, 410]) {
  test(`un ${status} borra solo esa suscripción`, async () => {
    const { business, sub } = await subscribed();
    const alive = await subscribe(business.admin);
    mockPush((target) => (target.endpoint === sub.endpoint ? status : null));
    assert.equal(await sendToAdmins(business.id, MESSAGE), 1);
    assert.deepEqual(await endpoints(business.id), [alive.endpoint]);
  });
}

test('otro error del servicio de push no borra ni lanza', async () => {
  const { business, sub } = await subscribed();
  mockPush(() => 500);
  assert.equal(await sendToAdmins(business.id, MESSAGE), 0);
  assert.deepEqual(await endpoints(business.id), [sub.endpoint]);
});

test('una falla de red no borra, no lanza y no frena a los demás', async () => {
  const { business, sub } = await subscribed();
  const second = await subscribe(business.admin);
  mock.restoreAll();
  mock.method(webpush, 'sendNotification', async (target) => {
    if (target.endpoint === sub.endpoint) throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    return { statusCode: 201 };
  });
  assert.equal(await sendToAdmins(business.id, MESSAGE), 1);
  assert.deepEqual(await endpoints(business.id), [sub.endpoint, second.endpoint]);
});
