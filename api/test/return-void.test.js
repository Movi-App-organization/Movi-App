import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  stockMovement,
  lastMovementId,
  createSale,
  getSale,
  request,
  voidMovement,
  restoreMovement,
} from './helpers.js';

// Venta de $333.00 cobrada y entregada (crédito por unidad: A = $81.00, B = $90.00):
//   A = first ×3 con descuento de línea $30, B = second ×1, descuento global $37.
async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const sale = await createSale(
    business,
    [
      { variantId: first.id, quantity: 3, discount: '30.00' },
      { variantId: second.id, quantity: 1 },
    ],
    { discount: '37.00', payments: [{ method: 'cash', amount: '333.00' }] },
  );
  return { business, product, first, second, sale };
}

const doReturn = (user, saleId, body) => request(user, 'POST', `/sales/${saleId}/returns`, body);

const refundBody = (items, extra = {}) => ({
  reason: 'Talle equivocado',
  items,
  resolution: 'refund',
  refundMethod: 'cash',
  ...extra,
});

async function makeReturn(business, saleId, items, extra) {
  const res = await doReturn(business.admin, saleId, refundBody(items, extra));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

// Cambia 1 de first (crédito $81) por 1 de `replacementVariantId` ($100): paga la diferencia de $19.
async function makeExchange(business, saleId, firstId, replacementVariantId) {
  const res = await doReturn(business.admin, saleId, {
    reason: 'Prefiere otro modelo',
    items: [{ variantId: firstId, quantity: 1, damaged: false }],
    resolution: 'exchange',
    exchange: { items: [{ variantId: replacementVariantId, quantity: 1 }], payments: [{ method: 'cash', amount: '19.00' }] },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

const stocks = async (business, product) => (await getProduct(business, product.id)).variants.map((v) => v.stock);

const getReturn = (business, id) => request(business.admin, 'GET', `/returns/${id}`);

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
}

function assertOk(res) {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

describe('anulación y recuperación de devoluciones', () => {
  before(startServer);
  after(stopServer);

  it('anular baja solo el stock sano y recuperar lo vuelve a subir; el crédito no cambia', async () => {
    const { business, product, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [
      { variantId: first.id, quantity: 1, damaged: false },
      { variantId: first.id, quantity: 1, damaged: true },
    ]);
    assert.deepEqual(await stocks(business, product), [8, 9]);

    const voided = assertOk(await voidMovement(business.admin, ret.id));
    assert.equal(voided.status, 'voided');
    assert.equal(voided.partial, false);
    assert.deepEqual(await stocks(business, product), [7, 9]);

    const detail = await getReturn(business, ret.id);
    assert.equal(detail.body.status, 'voided');
    assert.equal(detail.body.credit, '162.00');
    assert.equal(detail.body.refundAmount, '162.00');
    assert.deepEqual(detail.body.items.map((i) => i.unitCredit), ['81.00', '81.00']);

    const saleDuring = await getSale(business, sale.id);
    assert.equal(saleDuring.items[0].returnedQuantity, 0);
    assert.equal(saleDuring.returns[0].status, 'voided');

    const restored = assertOk(await restoreMovement(business.admin, ret.id));
    assert.equal(restored.status, 'active');
    assert.deepEqual(await stocks(business, product), [8, 9]);
    assert.equal((await getSale(business, sale.id)).items[0].returnedQuantity, 2);
  });

  it('una devolución solo con ítems dañados no toca el stock al anular ni al recuperar', async () => {
    const { business, product, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: true }]);

    assertOk(await voidMovement(business.admin, ret.id));
    assert.deepEqual(await stocks(business, product), [7, 9]);
    assertOk(await restoreMovement(business.admin, ret.id));
    assert.deepEqual(await stocks(business, product), [7, 9]);
  });

  it('si el stock ya se usó, anular es 409 y no cambia nada', async () => {
    const { business, product, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 8 }]);

    const res = await voidMovement(business.admin, ret.id);

    assertError(res, 409, 'INSUFFICIENT_STOCK');
    assert.deepEqual(await stocks(business, product), [0, 9]);
    assert.equal((await getReturn(business, ret.id)).body.status, 'active');
  });

  it('anular un cambio anula la venta del reemplazo, devuelve su stock y anula sus cobros', async () => {
    const { business, product, first, second, sale } = await setup();
    const ret = await makeExchange(business, sale.id, first.id, second.id);
    const exchangeId = ret.exchangeSale.id;
    assert.deepEqual(await stocks(business, product), [8, 8]);

    const voided = assertOk(await voidMovement(business.admin, ret.id));

    assert.equal(voided.status, 'voided');
    assert.deepEqual(await stocks(business, product), [7, 9]);
    const exchange = await getSale(business, exchangeId);
    assert.equal(exchange.status, 'voided');
    assert.deepEqual(exchange.payments.map((p) => p.status), ['voided']);

    const restored = assertOk(await restoreMovement(business.admin, ret.id));
    assert.equal(restored.status, 'active');
    assert.deepEqual(await stocks(business, product), [8, 8]);
    const exchangeAfter = await getSale(business, exchangeId);
    assert.equal(exchangeAfter.status, 'active');
    assert.deepEqual(exchangeAfter.payments.map((p) => p.status), ['active']);
    assert.equal(exchangeAfter.paidAmount, '19.00');
    assert.equal(exchangeAfter.paymentStatus, 'paid');
  });

  it('un cambio con devoluciones propias no se anula: 409 SALE_HAS_RETURNS', async () => {
    const { business, product, first, second, sale } = await setup();
    const ret = await makeExchange(business, sale.id, first.id, second.id);
    await makeReturn(business, ret.exchangeSale.id, [{ variantId: second.id, quantity: 1, damaged: false }]);
    const before = await stocks(business, product);

    const res = await voidMovement(business.admin, ret.id);

    assertError(res, 409, 'SALE_HAS_RETURNS');
    assert.deepEqual(await stocks(business, product), before);
    assert.equal((await getReturn(business, ret.id)).body.status, 'active');
    assert.equal((await getSale(business, ret.exchangeSale.id)).status, 'active');
  });

  it('recuperar cuando otra devolución ya devolvió todo es 400 RETURN_EXCEEDS_SOLD', async () => {
    const { business, product, first, sale } = await setup();
    const all = [{ variantId: first.id, quantity: 3, damaged: false }];
    const ret = await makeReturn(business, sale.id, all);
    assertOk(await voidMovement(business.admin, ret.id));
    await makeReturn(business, sale.id, all);

    const res = await restoreMovement(business.admin, ret.id);

    assertError(res, 400, 'RETURN_EXCEEDS_SOLD');
    assert.deepEqual(await stocks(business, product), [10, 9]);
    assert.equal((await getReturn(business, ret.id)).body.status, 'voided');
  });

  it('anuladas sus devoluciones, la venta original se puede anular', async () => {
    const { business, product, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);
    assertError(await voidMovement(business.admin, sale.id), 409, 'SALE_HAS_RETURNS');

    assertOk(await voidMovement(business.admin, ret.id));
    assertOk(await voidMovement(business.admin, sale.id));

    assert.deepEqual(await stocks(business, product), [10, 10]);
  });

  it('un seller no puede anular ni recuperar una devolución', async () => {
    const { business, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);

    assert.equal((await voidMovement(business.seller, ret.id)).status, 403);
    assertOk(await voidMovement(business.admin, ret.id));
    assert.equal((await restoreMovement(business.seller, ret.id)).status, 403);
  });

  it('anular y recuperar dejan details.audit, también en la venta del cambio', async () => {
    const { business, first, second, sale } = await setup();
    const ret = await makeExchange(business, sale.id, first.id, second.id);

    await voidMovement(business.admin, ret.id, { reason: 'Cambio cargado por error' });
    await restoreMovement(business.admin, ret.id, { reason: 'Era correcto' });

    for (const id of [ret.id, ret.exchangeSale.id]) {
      const movement = assertOk(await request(business.admin, 'GET', `/movements/${id}`));
      assert.deepEqual(
        movement.audit.map((a) => [a.action, a.reason, a.by.id]),
        [
          ['void', 'Cambio cargado por error', business.admin.id],
          ['restore', 'Era correcto', business.admin.id],
        ],
      );
    }
  });

  it('una devolución anulada aparece en la papelera y no en el historial', async () => {
    const { business, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);

    assertOk(await voidMovement(business.admin, ret.id));

    const trash = assertOk(await request(business.seller, 'GET', '/movements/trash?type=return'));
    assert.deepEqual(trash.items.map((m) => m.id), [ret.id]);
    const history = assertOk(await request(business.admin, 'GET', '/movements?type=return'));
    assert.equal(history.items.length, 0);
  });

  it('anular dos veces es 409 ALREADY_VOIDED y recuperar una activa, 409 NOT_VOIDED', async () => {
    const { business, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);

    assertError(await restoreMovement(business.admin, ret.id), 409, 'NOT_VOIDED');
    assertOk(await voidMovement(business.admin, ret.id));
    assertError(await voidMovement(business.admin, ret.id), 409, 'ALREADY_VOIDED');
  });

  it('recuperar con la venta original anulada es 409 SALE_VOIDED', async () => {
    const { business, product, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);
    assertOk(await voidMovement(business.admin, ret.id));
    assertOk(await voidMovement(business.admin, sale.id));

    assertError(await restoreMovement(business.admin, ret.id), 409, 'SALE_VOIDED');
    assert.deepEqual(await stocks(business, product), [10, 10]);
  });

  it('recuperar no revalida el cobro de la venta original', async () => {
    const { business, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);
    assertOk(await voidMovement(business.admin, ret.id));
    const payment = (await getSale(business, sale.id)).payments[0];
    assertOk(await request(business.admin, 'POST', `/payments/${payment.id}/void`, { reason: 'Cobro mal cargado' }));
    assert.equal((await getSale(business, sale.id)).paymentStatus, 'pending');

    assertOk(await restoreMovement(business.admin, ret.id));
  });

  it('recuperar con la creación de un producto del cambio anulada es 409 PRODUCT_VOIDED', async () => {
    const { business, first, sale } = await setup();
    const other = await createProduct(business);
    const creationId = await lastMovementId(business, 'product_create');
    const ret = await makeExchange(business, sale.id, first.id, other.variants[0].id);
    assertOk(await voidMovement(business.admin, ret.id));
    assertOk(await voidMovement(business.admin, creationId));

    assertError(await restoreMovement(business.admin, ret.id), 409, 'PRODUCT_VOIDED');
    assert.equal((await getReturn(business, ret.id)).body.status, 'voided');
    assert.equal((await getSale(business, ret.exchangeSale.id)).status, 'voided');
  });

  it('el stock de la devolución y el del cambio se netean al anular', async () => {
    const { business, product, first, sale } = await setup();
    // Se cambia 1 de first por otra de first: el stock neto no se mueve.
    const ret = await makeExchange(business, sale.id, first.id, first.id);
    assert.deepEqual(await stocks(business, product), [7, 9]);
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 7 }]);

    const res = await voidMovement(business.admin, ret.id);

    assertOk(res);
    assert.deepEqual(await stocks(business, product), [0, 9]);
  });

  it('cabeceras de otro negocio responden 404', async () => {
    const { business, first, sale } = await setup();
    const ret = await makeReturn(business, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]);
    const other = await createBusiness();

    assert.equal((await voidMovement(other.admin, ret.id)).status, 404);
  });
});
