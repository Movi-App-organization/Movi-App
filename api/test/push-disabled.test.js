import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import './push-off-env.js';
import { startServer, stopServer, createBusiness, createProduct, createSale, request } from './helpers.js';

before(startServer);
after(stopServer);

test('sin claves VAPID: publicKey null y las ventas funcionan', async () => {
  const business = await createBusiness();
  assert.deepEqual((await request(business.admin, 'GET', '/push/public-key')).body, { publicKey: null });
  const product = await createProduct(business);
  await createSale(business, [{ variantId: product.variants[0].id, quantity: 10 }]);
});
