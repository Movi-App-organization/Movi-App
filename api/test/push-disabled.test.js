import assert from 'node:assert/strict';
import { before, after, mock, test } from 'node:test';
import webpush from 'web-push';
import './push-off-env.js';
import { startServer, stopServer, createBusiness, createProduct, createSale, request } from './helpers.js';

const { sendToAdmins } = await import('../src/services/push-sender.js');

before(startServer);
after(stopServer);

test('sin claves VAPID: publicKey null y las ventas funcionan', async () => {
  const business = await createBusiness();
  assert.deepEqual((await request(business.admin, 'GET', '/push/public-key')).body, { publicKey: null });
  const product = await createProduct(business);
  await createSale(business, [{ variantId: product.variants[0].id, quantity: 10 }]);
});

test('sin claves VAPID no se envía nada, aunque haya suscripciones', async () => {
  const business = await createBusiness();
  const sub = { endpoint: 'https://push.example.test/apagado', keys: { p256dh: 'clave_p256dh', auth: 'clave_auth' } };
  assert.equal((await request(business.admin, 'POST', '/push/subscribe', sub)).status, 204);
  const send = mock.method(webpush, 'sendNotification', async () => ({ statusCode: 201 }));
  assert.equal(await sendToAdmins(business.id, { title: 'T', body: 'B' }), 0);
  assert.equal(send.mock.callCount(), 0);
});
