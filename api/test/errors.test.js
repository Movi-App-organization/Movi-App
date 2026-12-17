import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  createSale,
  stockMovement,
  voidMovement,
  restoreMovement,
  request,
  saleBody,
} from './helpers.js';

const { errorHandler } = await import('../src/middlewares/errorHandler.js');

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  return res.body.error;
}

function fakeRes() {
  const res = { statusCode: null, body: null };
  res.status = (code) => ((res.statusCode = code), res);
  res.json = (body) => ((res.body = body), res);
  return res;
}

describe('errores', () => {
  before(startServer);
  after(stopServer);

describe('INSUFFICIENT_STOCK siempre con [{ variantId, name, available, requested }]', () => {
  it('egreso, ajuste de stock en la edición del producto y recuperación', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;

    const out = assertError(
      await request(business.admin, 'POST', '/movements/stock-out', { reason: 'Rotura', items: [{ variantId: first.id, quantity: 11 }] }),
      409,
      'INSUFFICIENT_STOCK',
    );
    assert.deepEqual(out.details, [{ variantId: first.id, name: 'Remera · S', available: 10, requested: 11 }]);

    const edit = assertError(
      await request(business.admin, 'PATCH', `/products/${product.id}`, {
        reason: 'Conteo físico',
        variants: { update: [{ id: first.id, stockAdjustment: -999 }] },
      }),
      409,
      'INSUFFICIENT_STOCK',
    );
    assert.deepEqual(edit.details, [{ variantId: first.id, name: 'Remera · S', available: 10, requested: 999 }]);

    // Restaurar un egreso anulado vuelve a descontar: si el stock ya no alcanza, mismo formato.
    const egreso = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 4 }]);
    assert.equal((await voidMovement(business.admin, egreso.id)).status, 200);
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 10 }]);
    const restore = assertError(await restoreMovement(business.admin, egreso.id), 409, 'INSUFFICIENT_STOCK');
    assert.deepEqual(restore.details, [{ variantId: first.id, name: 'Remera · S', available: 0, requested: 4 }]);
  });

  it('un producto de una sola variante, sin valores, se nombra solo con el producto', async () => {
    const business = await createBusiness();
    const created = await request(business.admin, 'POST', '/products', {
      name: 'Gorra',
      categoryId: business.categoryIds[0],
      variants: [{ price: '100', initialStock: 1 }],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const variantId = created.body.variants[0].id;

    const sale = await request(business.admin, 'POST', '/sales', saleBody([{ variantId, quantity: 2 }]));
    const error = assertError(sale, 409, 'INSUFFICIENT_STOCK');
    assert.deepEqual(error.details, [{ variantId, name: 'Gorra', available: 1, requested: 2 }]);
  });
});

describe('SALE_HAS_RETURNS y EXCHANGE_SALE con details [{ id, ref }]', () => {
  async function setupExchange() {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    const sale = await createSale(business, [{ variantId: first.id, quantity: 2 }], { payments: [{ method: 'cash', amount: 200 }] });
    const ret = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'Prefiere otro modelo',
      resolution: 'exchange',
      refundMethod: 'cash',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      exchange: { items: [{ variantId: second.id, quantity: 1 }] },
    });
    assert.equal(ret.status, 201, JSON.stringify(ret.body));
    return { business, sale, ret: ret.body };
  }

  it('anular una venta con devoluciones activas', async () => {
    const { business, sale, ret } = await setupExchange();
    const error = assertError(await voidMovement(business.admin, sale.id), 409, 'SALE_HAS_RETURNS');
    assert.deepEqual(error.details, [{ id: ret.id, ref: ret.number }]);
    assert.match(ret.number, /^D-\d{4,}$/);
  });

  it('anular la venta de un cambio apunta a la devolución que la generó', async () => {
    const { business, ret } = await setupExchange();
    const error = assertError(await voidMovement(business.admin, ret.exchangeSale.id), 409, 'EXCHANGE_SALE');
    assert.deepEqual(error.details, [{ id: ret.id, ref: ret.number }]);
  });

  it('recuperar la venta de un cambio también lo indica', async () => {
    const { business, ret } = await setupExchange();
    assert.equal((await voidMovement(business.admin, ret.id)).status, 200);
    const error = assertError(await restoreMovement(business.admin, ret.exchangeSale.id), 409, 'EXCHANGE_SALE');
    assert.deepEqual(error.details, [{ id: ret.id, ref: ret.number }]);
  });

  it('anular la devolución de una venta que ya tiene otra devolución propia', async () => {
    const { business, ret } = await setupExchange();
    // La venta del cambio ya entregada y pagada admite devolución propia.
    const exchange = ret.exchangeSale;
    const detail = await request(business.admin, 'GET', `/sales/${exchange.id}`);
    const line = detail.body.items[0];
    const own = await request(business.admin, 'POST', `/sales/${exchange.id}/returns`, {
      reason: 'Devuelve el cambio',
      resolution: 'refund',
      refundMethod: 'cash',
      items: [{ variantId: line.variantId, quantity: 1, damaged: false }],
    });
    assert.equal(own.status, 201, JSON.stringify(own.body));
    const error = assertError(await voidMovement(business.admin, ret.id), 409, 'SALE_HAS_RETURNS');
    assert.deepEqual(error.details, [{ id: own.body.id, ref: own.body.number }]);
  });
});

describe('DUPLICATE, 413, LOCK_CONFLICT y mensajes en español', () => {
  it('DUPLICATE dice qué está repetido', async () => {
    const business = await createBusiness();

    assert.equal((await request(business.admin, 'POST', '/categories', { name: 'Camperas' })).status, 201);
    assert.equal(assertError(await request(business.admin, 'POST', '/categories', { name: 'Camperas' }), 409, 'DUPLICATE').message, 'Ya existe una categoría con ese nombre');

    const attr = await request(business.admin, 'POST', '/attributes', { name: 'Color', values: ['Rojo'] });
    assert.equal(attr.status, 201, JSON.stringify(attr.body));
    assert.equal(assertError(await request(business.admin, 'POST', '/attributes', { name: 'Color' }), 409, 'DUPLICATE').message, 'Ya existe un atributo con ese nombre');
    assert.equal(
      assertError(await request(business.admin, 'POST', `/attributes/${attr.body.id}/values`, { value: 'Rojo' }), 409, 'DUPLICATE').message,
      'Ya existe ese valor en el atributo',
    );

    const product = await createProduct(business);
    const [first, second] = product.variants;
    const patch = (id, code) =>
      request(business.admin, 'PATCH', `/products/${product.id}`, { reason: 'Cambio de código', variants: { update: [{ id, code }] } });
    assert.equal((await patch(first.id, 'REM-S')).status, 200);
    assert.equal(assertError(await patch(second.id, 'REM-S'), 409, 'DUPLICATE').message, 'Ya existe una variante con ese código');
  });

  it('un body de más de 1 MB responde 413 sin stack', async () => {
    const business = await createBusiness();
    const res = await request(business.admin, 'POST', '/sales', saleBody([{ variantId: 1, quantity: 1 }], { notes: 'x'.repeat(1_200_000) }));
    const error = assertError(res, 413, 'PAYLOAD_TOO_LARGE');
    assert.equal(error.stack, undefined);
  });

  it('lock wait timeout y deadlock de MySQL responden 409 LOCK_CONFLICT', () => {
    for (const code of ['ER_LOCK_WAIT_TIMEOUT', 'ER_LOCK_DEADLOCK']) {
      const res = fakeRes();
      errorHandler(Object.assign(new Error('x'), { code }), {}, res, () => {});
      assert.equal(res.statusCode, 409);
      assert.equal(res.body.error.code, 'LOCK_CONFLICT');
    }
  });

  it('los mensajes de validación de Zod salen en español', async () => {
    const business = await createBusiness();
    const res = await request(business.admin, 'POST', '/categories', {});
    const error = assertError(res, 400, 'VALIDATION_ERROR');
    assert.match(error.details[0].message, /Entrada inválida|esperaba/);
    assert.doesNotMatch(JSON.stringify(error.details), /Invalid|expected|Too small/);
  });
});
});
