import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  createSale,
  getSale,
  voidMovement,
  restoreMovement,
  request,
} from './helpers.js';

// Una devolución registrada ANTES del redondeo al peso puede tener centavos guardados (99.99).
// Leerla, anularla y recuperarla tiene que devolver lo guardado, nunca recalcularlo.
describe('devoluciones ya registradas con centavos', () => {
  before(startServer);
  after(stopServer);

  it('leer, anular y recuperar usan el crédito guardado en la base', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    const sale = await createSale(business, [{ variantId: first.id, quantity: 3, discount: '1' }], {
      payments: [{ method: 'cash', amount: '299' }],
    });
    const created = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'Talle equivocado',
      resolution: 'refund',
      refundMethod: 'cash',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.credit, '99.00');

    // Se simula el dato viejo: crédito por unidad, crédito y reintegro con centavos.
    await pool.query('UPDATE movement_items SET unit_price = 99.99 WHERE business_id = ? AND movement_id = ?', [business.id, created.body.id]);
    await pool.query(
      `UPDATE movements SET details = JSON_SET(details, '$.credit', '99.99', '$.refundAmount', '99.99')
       WHERE business_id = ? AND id = ?`,
      [business.id, created.body.id],
    );

    const assertStored = async (label) => {
      const ret = await request(business.admin, 'GET', `/returns/${created.body.id}`);
      assert.equal(ret.status, 200, JSON.stringify(ret.body));
      assert.equal(ret.body.credit, '99.99', label);
      assert.equal(ret.body.refundAmount, '99.99', label);
      assert.equal(ret.body.items[0].unitCredit, '99.99', label);
      const inSale = (await getSale(business, sale.id)).returns[0];
      assert.equal(inSale.credit, '99.99', label);
      assert.equal(inSale.refundAmount, '99.99', label);
    };

    await assertStored('al leer');
    assert.equal((await voidMovement(business.admin, created.body.id)).status, 200);
    await assertStored('después de anular');
    const restored = await restoreMovement(business.admin, created.body.id);
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    await assertStored('después de recuperar');

    // El valor guardado también sigue visible en el movimiento (details crudo).
    const movement = await request(business.admin, 'GET', `/movements/${created.body.id}`);
    assert.equal(movement.body.details.credit, '99.99');
  });
});
