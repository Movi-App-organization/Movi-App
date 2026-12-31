// Sin push-env.js: las variables VAPID no están, así que el push queda apagado.
import assert from 'node:assert/strict';
import { before, after, test, mock } from 'node:test';
import webpush from 'web-push';
import { startServer, stopServer, createBusiness, createProduct, createSale } from './helpers.js';

const { afterCommitSettled } = await import('../src/config/db.js');

before(startServer);
after(stopServer);

test('push apagado: la venta se guarda y no se envía nada', async () => {
  const send = mock.method(webpush, 'sendNotification', async () => {});
  const business = await createBusiness();
  const product = await createProduct(business);
  const sale = await createSale(business, [{ variantId: product.variants[0].id, quantity: 1 }]);
  await afterCommitSettled();
  assert.ok(sale.id);
  assert.equal(send.mock.callCount(), 0);
});
