import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  request,
} from './helpers.js';

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  return res.body.error;
}

const stockOf = async (business, productId) => (await getProduct(business, productId)).variants.map((v) => v.stock);

async function countMovements(business, type) {
  const [rows] = await pool.query('SELECT COUNT(*) AS total FROM movements WHERE business_id = ? AND type = ?', [
    business.id,
    type,
  ]);
  return Number(rows[0].total);
}

before(startServer);
after(stopServer);

describe('ingreso y egreso de stock (Fase 2)', () => {
  it('el ingreso devuelve ref I-xxxx y units con varias líneas, y suma el stock', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [a, b] = product.variants;

    const res = await request(business.admin, 'POST', '/movements/stock-in', {
      items: [
        { variantId: a.id, quantity: 5, unitCost: '50' },
        { variantId: b.id, quantity: 7, unitCost: '50' },
      ],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.type, 'stock_in');
    assert.equal(res.body.ref, `I-${String(res.body.id).padStart(4, '0')}`);
    assert.equal(res.body.units, 12);
    assert.equal(typeof res.body.units, 'number');
    // El resto de la respuesta no cambia.
    assert.equal(res.body.items.length, 2);
    assert.ok(res.body.createdAt);
    assert.deepEqual(await stockOf(business, product.id), [15, 17]);
  });

  it('el egreso devuelve ref E-xxxx y units (positivo), y resta el stock', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [a, b] = product.variants;

    const res = await request(business.admin, 'POST', '/movements/stock-out', {
      reason: 'Rotura',
      items: [
        { variantId: a.id, quantity: 3 },
        { variantId: b.id, quantity: 2 },
      ],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.type, 'stock_out');
    assert.equal(res.body.ref, `E-${String(res.body.id).padStart(4, '0')}`);
    assert.equal(res.body.units, 5);
    assert.deepEqual(await stockOf(business, product.id), [7, 8]);
  });

  it('roles: el vendedor no ingresa ni egresa (403, y no cambia nada)', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [a] = product.variants;

    assertError(
      await request(business.seller, 'POST', '/movements/stock-in', { items: [{ variantId: a.id, quantity: 2, unitCost: '50' }] }),
      403,
      'FORBIDDEN',
    );
    assertError(
      await request(business.seller, 'POST', '/movements/stock-out', { reason: 'Rotura', items: [{ variantId: a.id, quantity: 1 }] }),
      403,
      'FORBIDDEN',
    );
    assert.equal(await countMovements(business, 'stock_in'), 0);
    assert.equal(await countMovements(business, 'stock_out'), 0);
    assert.deepEqual(await stockOf(business, product.id), [10, 10]);
  });

  it('aislamiento: una variante de otro negocio da 422 y no toca su stock', async () => {
    const mine = await createBusiness();
    const other = await createBusiness();
    const otherProduct = await createProduct(other);
    const [foreign] = otherProduct.variants;

    assertError(
      await request(mine.admin, 'POST', '/movements/stock-in', { items: [{ variantId: foreign.id, quantity: 4, unitCost: '50' }] }),
      422,
      'INVALID_REFERENCE',
    );
    assertError(
      await request(mine.admin, 'POST', '/movements/stock-out', { reason: 'Rotura', items: [{ variantId: foreign.id, quantity: 4 }] }),
      422,
      'INVALID_REFERENCE',
    );
    assert.deepEqual(await stockOf(other, otherProduct.id), [10, 10]);
    assert.equal(await countMovements(mine, 'stock_in'), 0);
    assert.equal(await countMovements(mine, 'stock_out'), 0);
  });

  it('egreso que no alcanza: 409 con details, y no cambia stock ni movimientos (ni siquiera las líneas que sí alcanzaban)', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [a, b] = product.variants;

    const error = assertError(
      await request(business.admin, 'POST', '/movements/stock-out', {
        reason: 'Rotura',
        items: [
          { variantId: a.id, quantity: 3 },
          { variantId: b.id, quantity: 11 },
        ],
      }),
      409,
      'INSUFFICIENT_STOCK',
    );
    assert.equal(error.details.length, 1);
    assert.deepEqual(
      { variantId: error.details[0].variantId, available: error.details[0].available, requested: error.details[0].requested },
      { variantId: b.id, available: 10, requested: 11 },
    );
    assert.equal(typeof error.details[0].name, 'string');
    assert.deepEqual(await stockOf(business, product.id), [10, 10]);
    assert.equal(await countMovements(business, 'stock_out'), 0);
  });

  it('ingreso a una variante inactiva: 422 VARIANT_INACTIVE y no cambia nada', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [a] = product.variants;
    await pool.query('UPDATE variants SET active = 0 WHERE business_id = ? AND id = ?', [business.id, a.id]);

    const error = assertError(
      await request(business.admin, 'POST', '/movements/stock-in', { items: [{ variantId: a.id, quantity: 1, unitCost: '50' }] }),
      422,
      'VARIANT_INACTIVE',
    );
    assert.deepEqual(error.details.variantIds, [a.id]);
    assert.equal(await countMovements(business, 'stock_in'), 0);
    const [rows] = await pool.query('SELECT stock FROM variants WHERE business_id = ? AND id = ?', [business.id, a.id]);
    assert.equal(rows[0].stock, 10);
  });

  it('dos egresos simultáneos del mismo stock: uno pasa, el otro da 409 y el stock nunca queda negativo', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [a] = product.variants;
    const out = () =>
      request(business.admin, 'POST', '/movements/stock-out', { reason: 'Rotura', items: [{ variantId: a.id, quantity: 7 }] });

    const results = await Promise.all([out(), out()]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 409], JSON.stringify(results.map((r) => r.body)));
    assert.equal(results.find((r) => r.status === 409).body.error.code, 'INSUFFICIENT_STOCK');
    assert.deepEqual(await stockOf(business, product.id), [3, 10]);
    assert.equal(await countMovements(business, 'stock_out'), 1);
  });

  it('validación: líneas vacías, cantidad 0 y variantes repetidas dan 400; egreso sin motivo da 400', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [a] = product.variants;

    assertError(await request(business.admin, 'POST', '/movements/stock-in', { items: [] }), 400, 'VALIDATION_ERROR');
    assertError(
      await request(business.admin, 'POST', '/movements/stock-in', { items: [{ variantId: a.id, quantity: 0, unitCost: '50' }] }),
      400,
      'VALIDATION_ERROR',
    );
    assertError(
      await request(business.admin, 'POST', '/movements/stock-in', {
        items: [
          { variantId: a.id, quantity: 1, unitCost: '50' },
          { variantId: a.id, quantity: 1, unitCost: '50' },
        ],
      }),
      400,
      'VALIDATION_ERROR',
    );
    assertError(
      await request(business.admin, 'POST', '/movements/stock-out', { items: [{ variantId: a.id, quantity: 1 }] }),
      400,
      'VALIDATION_ERROR',
    );
    assert.equal(await countMovements(business, 'stock_in'), 0);
  });
});
