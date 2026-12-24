import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  loadStock,
  getProduct,
  lastMovementId,
  stockMovement,
  createSale,
  saleBody,
  editProduct,
  voidMovement,
  restoreMovement,
  request,
} from './helpers.js';

before(startServer);
after(stopServer);

const ok = (res, status = 200) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body;
};

const costs = (product) => product.variants.map((v) => v.cost);

const countProducts = async (business) => {
  const [rows] = await pool.query('SELECT COUNT(*) AS n FROM products WHERE business_id = ?', [business.id]);
  return Number(rows[0].n);
};

const detailsOf = async (movementId) => {
  const [rows] = await pool.query('SELECT details FROM movements WHERE id = ?', [movementId]);
  return typeof rows[0].details === 'string' ? JSON.parse(rows[0].details) : rows[0].details;
};

const byIds = (business, variant) => ({
  name: 'Remera',
  categoryId: business.categoryIds[0],
  variants: [{ valueIds: [business.valueIds[0]], price: '100', ...variant }],
});

describe('costo por variante', () => {
  it('el alta guarda el costo de cada variante, por valueIds y por nombres, y acepta 0', async () => {
    const business = await createBusiness();
    const withIds = ok(
      await request(business.admin, 'POST', '/products', {
        name: 'Remera',
        categoryId: business.categoryIds[0],
        variants: [
          { valueIds: [business.valueIds[0]], price: '100', cost: 60 },
          { valueIds: [business.valueIds[1]], price: '100', cost: 0 },
        ],
      }),
      201,
    );
    assert.deepEqual(costs(withIds), ['60.00', '0.00']);

    const withNames = ok(
      await request(business.admin, 'POST', '/products', {
        name: 'Buzo',
        categoryId: business.categoryIds[0],
        attributes: [{ name: 'Color', values: ['Negro', 'Rojo'] }],
        variants: [
          { values: { Color: 'Negro' }, price: 100, cost: '0' },
          { values: { Color: 'Rojo' }, price: 100, cost: '75.00' },
        ],
      }),
      201,
    );
    assert.deepEqual(costs(await getProduct(business, withNames.id)), ['0.00', '75.00']);
  });

  it('sin costo, con centavos, negativo o con texto: 400 y no crea el producto', async () => {
    const business = await createBusiness();
    for (const variant of [{}, { cost: '50.5' }, { cost: -1 }, { cost: 'abc' }]) {
      const res = await request(business.admin, 'POST', '/products', byIds(business, variant));
      assert.equal(res.status, 400, JSON.stringify(variant));
      assert.equal(res.body.error.details[0].path, 'variants.0.cost');
    }
    assert.equal(await countProducts(business), 0);

    const product = await createProduct(business);
    const add = await request(business.admin, 'PATCH', `/products/${product.id}`, {
      reason: 'Agregar talle',
      variants: { add: [{ valueIds: [business.valueIds[2]], price: '100' }] },
    });
    assert.equal(add.status, 400, JSON.stringify(add.body));
    assert.equal(add.body.error.details[0].path, 'variants.add.0.cost');
  });

  it('el producto nace con stock 0; con initialStock: 400', async () => {
    const business = await createBusiness();
    const created = ok(await request(business.admin, 'POST', '/products', byIds(business, { cost: 50 })), 201);
    assert.deepEqual([created.totalStock, created.variants[0].stock, created.stockStatus], [0, 0, 'out']);

    for (const initialStock of [0, 5]) {
      const res = await request(business.admin, 'POST', '/products', byIds(business, { cost: 50, initialStock }));
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.equal(res.body.error.details[0].path, 'variants.0.initialStock');
      assert.equal(res.body.error.details[0].message, 'El stock se carga con una compra de productos');
    }
    assert.equal(await countProducts(business), 1);
  });

  it('un alta vieja con stock inicial se ve, se anula y se recupera bien', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const createId = await lastMovementId(business, 'product_create');
    // Así quedaban las altas anteriores: con un ítem por variante con stock inicial.
    for (const variant of product.variants) {
      await pool.query(
        'INSERT INTO movement_items (business_id, movement_id, variant_id, quantity, unit_price) VALUES (?, ?, ?, 10, 100)',
        [business.id, createId, variant.id],
      );
    }
    const stocks = async () => (await getProduct(business, product.id)).variants.map((v) => v.stock);

    const detail = ok(await request(business.admin, 'GET', `/movements/${createId}`));
    assert.deepEqual(detail.variants.map((v) => v.initialStock), [10, 10]);

    ok(await voidMovement(business.admin, createId));
    assert.deepEqual(await stocks(), [0, 0]);
    ok(await restoreMovement(business.admin, createId));
    assert.deepEqual(await stocks(), [10, 10]);
  });

  it('editar el costo guarda el anterior y el nuevo; el mismo costo no se registra', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;

    const movementId = await editProduct(business, product.id, {
      variants: { update: [{ id: first.id, cost: 80 }, { id: second.id, cost: '50' }] },
    });

    assert.deepEqual((await detailsOf(movementId)).variantsUpdated, [
      { variantId: first.id, changes: { cost: { before: '50.00', after: '80.00' } } },
    ]);
    assert.deepEqual(costs(await getProduct(business, product.id)), ['80.00', '50.00']);
  });

  it('anular la edición vuelve al costo anterior y recuperarla lo aplica', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const movementId = await editProduct(business, product.id, {
      variants: { update: [{ id: product.variants[0].id, cost: 80 }] },
    });

    const voided = ok(await voidMovement(business.admin, movementId));
    assert.deepEqual([voided.partial, voided.notReverted], [false, []]);
    assert.deepEqual(costs(await getProduct(business, product.id)), ['50.00', '50.00']);

    const restored = ok(await restoreMovement(business.admin, movementId));
    assert.deepEqual([restored.partial, restored.notReverted], [false, []]);
    assert.deepEqual(costs(await getProduct(business, product.id)), ['80.00', '50.00']);
  });

  it('si un ingreso cambió el costo después de la edición, anularla deja el del ingreso y lo informa', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    const movementId = await editProduct(business, product.id, {
      variants: { update: [{ id: first.id, cost: 80 }] },
    });
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1, unitCost: 90 }]);

    const voided = ok(await voidMovement(business.admin, movementId));
    assert.equal(voided.partial, true);
    assert.deepEqual(voided.notReverted, [{ entity: 'variant', id: first.id, field: 'cost' }]);
    assert.equal((await getProduct(business, product.id)).variants[0].cost, '90.00');
  });

  it('el vendedor no da de alta, edita, ingresa, egresa ni crea categorías, pero sigue vendiendo', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    const seller = (method, path, body) => request(business.seller, method, path, body);
    const items = [{ variantId: first.id, quantity: 1, unitCost: 60 }];

    const forbidden = [
      ['POST', '/products', byIds(business, { cost: 50 })],
      ['PATCH', `/products/${product.id}`, { reason: 'Cambio', name: 'X' }],
      ['POST', '/movements/stock-in', { items }],
      ['POST', '/movements/stock-out', { reason: 'Rotura', items }],
      ['POST', '/categories', { name: 'Camperas' }],
    ];
    for (const [method, path, body] of forbidden) {
      const res = await seller(method, path, body);
      assert.equal(res.status, 403, `${method} ${path}: ${JSON.stringify(res.body)}`);
    }

    const sale = ok(await seller('POST', '/sales', saleBody([{ variantId: first.id, quantity: 2 }], { delivered: false })), 201);
    ok(await seller('POST', `/sales/${sale.id}/payments`, { method: 'cash', amount: 200 }), 201);
    ok(await seller('POST', `/sales/${sale.id}/deliver`));
    const back = { variantId: first.id, quantity: 1, damaged: false };
    ok(await seller('POST', `/sales/${sale.id}/returns`, {
      reason: 'No le gustó', resolution: 'refund', refundMethod: 'cash', items: [back],
    }), 201);
    ok(await seller('POST', `/sales/${sale.id}/returns`, {
      reason: 'Otro talle', resolution: 'exchange', items: [back], exchange: { items: [{ variantId: second.id, quantity: 1 }] },
    }), 201);
  });

  it('el vendedor no recibe costos en ninguna respuesta; el admin sí', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    const stockIn = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 2, unitCost: 60 }]);
    const editId = await editProduct(business, product.id, { variants: { update: [{ id: first.id, cost: 80 }] } });
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }]);
    const createId = await lastMovementId(business, 'product_create');

    const paths = [
      '/products',
      `/products/${product.id}`,
      '/variants?q=remera',
      `/variants/by-code/${first.code}`,
      '/movements?status=all',
      `/movements/${stockIn.id}`,
      `/movements/${editId}`,
      `/movements/${createId}`,
      `/movements/${sale.id}`,
      '/sales',
      `/sales/${sale.id}`,
      '/dashboard',
    ];
    // Rastros de costo en cualquier nivel: las claves, el cambio `cost` del historial y los dos
    // valores que solo existen como costo en este test (60.00 y 80.00).
    const leak = /"(cost|unitCost|subtotalCost|totalCost|costBefore|purchaseCost|finalCost|finalSubtotal|extraCosts|extraTotal|extraPerUnit|purchaseTotal)":|"field":"cost"|"(60|80)\.00"/;
    for (const path of paths) {
      const res = ok(await request(business.seller, 'GET', path));
      assert.doesNotMatch(JSON.stringify(res), leak, path);
    }

    const admin = async (path) => ok(await request(business.admin, 'GET', path));
    assert.equal((await admin(`/products/${product.id}`)).variants[0].cost, '80.00');
    assert.equal((await admin('/variants?q=remera'))[0].cost, '80.00');
    assert.equal((await admin(`/variants/by-code/${first.code}`)).variant.cost, '80.00');
    const detail = await admin(`/movements/${stockIn.id}`);
    assert.deepEqual([detail.totalCost, detail.items[0].unitPrice], ['120.00', '60.00']);
    assert.equal((await admin(`/movements/${editId}`)).changes[0].field, 'cost');
  });

  it('outOfStockCount cuenta variantes activas en 0: ninguna, algunas y todas', async () => {
    const business = await createBusiness();
    const other = await createBusiness();
    await loadStock(other, await createProduct(other), [0, 0]);
    const product = await createProduct(business);
    const [first, second] = product.variants;

    const counts = async () => {
      const list = ok(await request(business.admin, 'GET', '/products'));
      return [
        (await getProduct(business, product.id)).outOfStockCount,
        list.items.find((item) => item.id === product.id).outOfStockCount,
        ok(await request(business.admin, 'GET', '/dashboard')).outOfStockCount,
      ];
    };
    assert.deepEqual(await counts(), [0, 0, 0]);
    await loadStock(business, product, [0, 10]);
    assert.deepEqual(await counts(), [1, 1, 1]);
    await loadStock(business, product, [0, 0]);
    assert.deepEqual(await counts(), [2, 2, 2]);
    await pool.query('UPDATE variants SET active = 0 WHERE business_id = ? AND id = ?', [business.id, first.id]);
    assert.deepEqual(await counts(), [1, 1, 1]);
    await pool.query('UPDATE variants SET active = 0 WHERE business_id = ? AND id = ?', [business.id, second.id]);
    assert.deepEqual(await counts(), [0, 0, 0]);
  });
});
