import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createSale,
  getProduct,
  loadStock,
  request,
  saleBody,
} from './helpers.js';

const { withTransaction } = await import('../src/config/db.js');

const ROUNDS = 10;
const PER_ROUND = 4;

async function productWithStock(business, stock) {
  const res = await request(business.admin, 'POST', '/products', {
    name: 'Remera',
    categoryId: business.categoryIds[0],
    variants: business.valueIds.slice(0, 2).map((valueId) => ({ valueIds: [valueId], price: '100', cost: '50' })),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return loadStock(business, res.body, [stock, stock]);
}

// Resume los estados de una tanda de requests y falla si alguno no es 2xx.
function assertAllOk(results, label) {
  const failed = results.filter((res) => res.status >= 300);
  assert.equal(
    failed.length,
    0,
    `${label}: ${failed.length} de ${results.length} fallaron: ${JSON.stringify(failed.slice(0, 3).map((r) => r.body.error))}`,
  );
}

before(startServer);
after(stopServer);

describe('concurrencia entre ventas, devoluciones y edición del mismo producto', () => {
  it('ventas y ediciones simultáneas: ningún LOCK_CONFLICT y el stock cierra', async () => {
    const business = await createBusiness();
    const product = await productWithStock(business, 1000);
    const [first, second] = product.variants;

    let sold = [0, 0];
    let adjusted = [0, 0];
    const results = [];

    for (let round = 0; round < ROUNDS; round += 1) {
      const requests = [];
      for (let i = 0; i < PER_ROUND; i += 1) {
        const target = (round + i) % 2;
        sold[target] += 1;
        requests.push(request(business.admin, 'POST', '/sales', saleBody([{ variantId: [first, second][target].id, quantity: 1 }])));

        const editVariant = [first, second][(round + i + 1) % 2];
        adjusted[(round + i + 1) % 2] += 1;
        requests.push(
          request(business.admin, 'PATCH', `/products/${product.id}`, {
            reason: 'Ajuste concurrente',
            variants: { update: [{ id: editVariant.id, price: String(100 + round * PER_ROUND + i + 1), stockAdjustment: 1 }] },
          }),
        );
      }
      results.push(...(await Promise.all(requests)));
    }

    assertAllOk(results, 'venta vs edición');
    const final = (await getProduct(business, product.id)).variants.map((v) => v.stock);
    assert.deepEqual(final, [1000 - sold[0] + adjusted[0], 1000 - sold[1] + adjusted[1]]);
  });

  it('devoluciones y cambios contra ediciones simultáneas: ningún LOCK_CONFLICT', async () => {
    const business = await createBusiness();
    const product = await productWithStock(business, 1000);
    const [first, second] = product.variants;
    const sales = [];
    for (let i = 0; i < PER_ROUND * 2; i += 1) {
      sales.push(await createSale(business, [{ variantId: first.id, quantity: 2 }], { payments: [{ method: 'cash', amount: 200 }] }));
    }

    const requests = [];
    sales.forEach((sale, index) => {
      const exchange = index % 2 === 0;
      requests.push(
        request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
          reason: 'Prueba de concurrencia',
          resolution: exchange ? 'exchange' : 'refund',
          refundMethod: 'cash',
          items: [{ variantId: first.id, quantity: 1, damaged: index % 3 === 0 }],
          ...(exchange ? { exchange: { items: [{ variantId: second.id, quantity: 1 }] } } : {}),
        }),
      );
      requests.push(
        request(business.admin, 'PATCH', `/products/${product.id}`, {
          reason: 'Ajuste concurrente',
          variants: { update: [{ id: [first, second][index % 2].id, price: String(110 + index), stockAdjustment: 1 }] },
        }),
      );
    });

    assertAllOk(await Promise.all(requests), 'devolución vs edición');
  });
});

describe('withTransaction: reintento solo ante deadlock', () => {
  const deadlock = () => Object.assign(new Error('Deadlock found'), { code: 'ER_LOCK_DEADLOCK', errno: 1213 });

  async function countBusinesses(slug) {
    const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM businesses WHERE slug = ?', [slug]);
    return row.n;
  }

  it('reintenta con rollback entre intentos y termina bien al tercero', async () => {
    const slug = `retry-${randomUUID().slice(0, 8)}`;
    let attempts = 0;

    const result = await withTransaction(async (conn) => {
      attempts += 1;
      // Si el rollback del intento anterior no ocurriera, este insert chocaría por slug repetido.
      await conn.query('INSERT INTO businesses (slug, name) VALUES (?, ?)', [slug, slug]);
      if (attempts < 3) throw deadlock();
      return 'ok';
    });

    assert.equal(result, 'ok');
    assert.equal(attempts, 3);
    assert.equal(await countBusinesses(slug), 1);
  });

  it('con deadlock en los 3 intentos, lanza el error original (409 LOCK_CONFLICT en la API)', async () => {
    let attempts = 0;
    await assert.rejects(
      withTransaction(async () => {
        attempts += 1;
        throw deadlock();
      }),
      (error) => error.code === 'ER_LOCK_DEADLOCK',
    );
    assert.equal(attempts, 3);
  });

  it('no reintenta otros errores, ni siquiera lock wait timeout', async () => {
    for (const error of [new Error('boom'), Object.assign(new Error('timeout'), { code: 'ER_LOCK_WAIT_TIMEOUT', errno: 1205 })]) {
      let attempts = 0;
      await assert.rejects(
        withTransaction(async () => {
          attempts += 1;
          throw error;
        }),
        (caught) => caught === error,
      );
      assert.equal(attempts, 1);
    }
  });

  it('cada intento arranca en READ COMMITTED si se pidió (ve lo que otra conexión confirma)', async () => {
    const slug = `rc-${randomUUID().slice(0, 8)}`;
    await pool.query('INSERT INTO businesses (slug, name) VALUES (?, ?)', [slug, 'inicial']);
    const seen = [];
    let attempts = 0;

    await withTransaction(
      async (conn) => {
        attempts += 1;
        await conn.query('SELECT name FROM businesses WHERE slug = ?', [slug]); // fija la foto en REPEATABLE READ
        await pool.query('UPDATE businesses SET name = ? WHERE slug = ?', [`intento-${attempts}`, slug]);
        const [[row]] = await conn.query('SELECT name FROM businesses WHERE slug = ?', [slug]);
        seen.push(row.name);
        if (attempts < 2) throw deadlock();
      },
      { readCommitted: true },
    );

    assert.deepEqual(seen, ['intento-1', 'intento-2']);
  });
});
