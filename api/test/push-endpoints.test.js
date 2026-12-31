import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { subscription } from './push-env.js';
import { startServer, stopServer, createBusiness, request, rawRequest, pool } from './helpers.js';

before(startServer);
after(stopServer);

const rows = async (businessId) => {
  const [result] = await pool.query('SELECT user_id, p256dh FROM push_subscriptions WHERE business_id = ?', [businessId]);
  return result;
};

test('sin token 401 y vendedor 403', async () => {
  const business = await createBusiness();
  for (const [method, path] of [['GET', '/push/public-key'], ['POST', '/push/subscribe'], ['DELETE', '/push/subscribe']]) {
    assert.equal((await rawRequest(method, path)).status, 401);
    assert.equal((await request(business.seller, method, path)).status, 403);
  }
});

test('public-key devuelve la clave pública', async () => {
  const business = await createBusiness();
  const res = await request(business.admin, 'GET', '/push/public-key');
  assert.deepEqual(res.body, { publicKey: process.env.VAPID_PUBLIC_KEY });
});

test('subscribe crea y después actualiza la misma fila', async () => {
  const business = await createBusiness();
  const sub = subscription();
  assert.equal((await request(business.admin, 'POST', '/push/subscribe', sub)).status, 204);
  const again = { ...sub, expirationTime: null, keys: { ...sub.keys, p256dh: 'otra' } };
  assert.equal((await request(business.admin, 'POST', '/push/subscribe', again)).status, 204);
  assert.deepEqual(await rows(business.id), [{ user_id: business.admin.id, p256dh: 'otra' }]);
});

test('el mismo navegador pasa a ser del último admin que se suscribe', async () => {
  const business = await createBusiness();
  await pool.query("UPDATE user_businesses SET role = 'admin' WHERE business_id = ? AND user_id = ?", [business.id, business.seller.id]);
  const sub = subscription();
  await request(business.admin, 'POST', '/push/subscribe', sub);
  await request(business.seller, 'POST', '/push/subscribe', sub);
  assert.deepEqual(await rows(business.id), [{ user_id: business.seller.id, p256dh: 'clave_p256dh' }]);
});

test('body inválido da 400', async () => {
  const business = await createBusiness();
  const sub = subscription();
  const invalid = [
    {},
    { endpoint: sub.endpoint },
    { ...sub, endpoint: 'http://inseguro.test' },
    { ...sub, businessId: business.id },
    { ...sub, keys: { ...sub.keys, auth: 'con espacios' } },
  ];
  for (const body of invalid) {
    const res = await request(business.admin, 'POST', '/push/subscribe', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
  assert.equal((await request(business.admin, 'DELETE', '/push/subscribe', {})).status, 400);
  assert.equal((await rows(business.id)).length, 0);
});

test('DELETE borra solo la propia y no cruza negocios', async () => {
  const business = await createBusiness();
  const other = await createBusiness();
  const sub = subscription();
  await request(business.admin, 'POST', '/push/subscribe', sub);
  await request(other.admin, 'POST', '/push/subscribe', sub);

  // El otro negocio borra la suya: la de este queda.
  assert.equal((await request(other.admin, 'DELETE', '/push/subscribe', { endpoint: sub.endpoint })).status, 204);
  assert.equal((await rows(business.id)).length, 1);
  assert.equal((await rows(other.id)).length, 0);

  // La fila es de otro usuario del mismo negocio: no se borra.
  await pool.query("UPDATE user_businesses SET role = 'admin' WHERE business_id = ? AND user_id = ?", [business.id, business.seller.id]);
  await request(business.seller, 'DELETE', '/push/subscribe', { endpoint: sub.endpoint });
  assert.equal((await rows(business.id)).length, 1);

  await request(business.admin, 'DELETE', '/push/subscribe', { endpoint: sub.endpoint });
  assert.equal((await rows(business.id)).length, 0);
});
