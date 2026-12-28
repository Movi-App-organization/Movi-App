import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  loadStock,
  stockMovement,
  createSale,
  editProduct,
  lastMovementId,
  voidMovement,
  restoreMovement,
  request,
} from './helpers.js';

function assertOk(res, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body;
}

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  return res.body.error;
}

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business); // S y M con 10 unidades
  const [first, second] = product.variants;
  return { business, product, first, second };
}

const patch = (user, productId, body) =>
  request(user, 'PATCH', `/products/${productId}`, { reason: 'Cambio de prueba', ...body });

// Deja el stock del producto en 0 sin crear movimientos.
async function emptyStock(business, productId) {
  await pool.query('UPDATE variants SET stock = 0 WHERE business_id = ? AND product_id = ?', [business.id, productId]);
}

async function deactivate(business, productId) {
  await emptyStock(business, productId);
  assertOk(await patch(business.admin, productId, { active: false }));
  return lastMovementId(business, 'product_edit');
}

// Stock, cobros, pagos de compra y estado de los movimientos: lo que un rechazo no puede tocar.
async function snapshot(business) {
  const read = async (sql) => (await pool.query(sql, [business.id]))[0];
  return {
    variants: await read('SELECT id, stock, active, price, cost FROM variants WHERE business_id = ? ORDER BY id'),
    products: await read('SELECT id, active FROM products WHERE business_id = ? ORDER BY id'),
    payments: await read('SELECT id, status FROM sale_payments WHERE business_id = ? ORDER BY id'),
    purchasePayments: await read('SELECT id, status FROM purchase_payments WHERE business_id = ? ORDER BY id'),
    sales: await read('SELECT movement_id, paid_amount, payment_status FROM sales WHERE business_id = ? ORDER BY movement_id'),
    movements: await read('SELECT id, status FROM movements WHERE business_id = ? ORDER BY id'),
  };
}

async function assertBlocked(business, run, product) {
  const before = await snapshot(business);
  const error = assertError(await run(), 409, 'PRODUCT_INACTIVE');
  assert.equal(
    error.message,
    'El producto está dado de baja. Reactivalo desde Productos para anular o recuperar sus movimientos.',
  );
  assert.deepEqual(error.details, [{ productId: product.id, name: product.name }]);
  assert.deepEqual(await snapshot(business), before);
}

async function saleFor(business, variantId) {
  return createSale(business, [{ variantId, quantity: 2 }], { payments: [{ method: 'cash', amount: '200.00' }] });
}

async function purchaseFor(business, variantId) {
  return assertOk(
    await request(business.admin, 'POST', '/movements/stock-in', {
      reason: 'Compra de prueba',
      items: [{ variantId, quantity: 3, unitCost: '50' }],
      payment: { method: 'cash', amount: '150' },
    }),
    201,
  );
}

async function returnFor(business, saleId, variantId, extra = {}) {
  return assertOk(
    await request(business.admin, 'POST', `/sales/${saleId}/returns`, {
      reason: 'Talle equivocado',
      items: [{ variantId, quantity: 1, damaged: false }],
      resolution: 'refund',
      refundMethod: 'cash',
      ...extra,
    }),
    201,
  );
}

const exchangeFor = (business, saleId, variantId, replacementId) =>
  returnFor(business, saleId, variantId, {
    resolution: 'exchange',
    refundMethod: undefined,
    exchange: { items: [{ variantId: replacementId, quantity: 1 }] },
  });

// Cada caso crea un movimiento y devuelve su id.
const CASES = {
  venta: async ({ business, first }) => (await saleFor(business, first.id)).id,
  compra: async ({ business, first }) => (await purchaseFor(business, first.id)).id,
  egreso: async ({ business, first }) => (await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 1 }])).id,
  devolución: async ({ business, first }) => {
    const sale = await saleFor(business, first.id);
    return (await returnFor(business, sale.id, first.id)).id;
  },
  cambio: async ({ business, first, second }) => {
    const sale = await saleFor(business, first.id);
    return (await exchangeFor(business, sale.id, first.id, second.id)).id;
  },
  edición: ({ business, product }) => editProduct(business, product.id, { name: 'Remera nueva' }),
  alta: ({ business }) => lastMovementId(business, 'product_create'),
};

before(startServer);
after(stopServer);

describe('producto dado de baja: sus movimientos no se anulan ni recuperan', () => {
  for (const [name, create] of Object.entries(CASES)) {
    it(`anular: ${name}`, async () => {
      const context = await setup();
      const movementId = await create(context);
      await deactivate(context.business, context.product.id);
      const current = await getProduct(context.business, context.product.id);
      await assertBlocked(context.business, () => voidMovement(context.business.admin, movementId), current);
    });

    it(`recuperar: ${name}`, async () => {
      const context = await setup();
      const movementId = await create(context);
      const { business, product } = context;
      // El alta solo se anula sin otros movimientos, y anulada tiene su propia regla (ver abajo).
      if (name === 'alta') return;
      assertOk(await voidMovement(business.admin, movementId));
      await deactivate(business, product.id);
      const current = await getProduct(business, product.id);
      await assertBlocked(business, () => restoreMovement(business.admin, movementId), current);
    });
  }

  it('anular la propia baja también se rechaza', async () => {
    const { business, product } = await setup();
    const bajaId = await deactivate(business, product.id);
    const current = await getProduct(business, product.id);
    await assertBlocked(business, () => voidMovement(business.admin, bajaId), current);
  });

  it('con varios productos alcanza con que uno esté inactivo, y details trae solo ese', async () => {
    const { business, product, first } = await setup();
    const other = await createProduct(business);
    const sale = await createSale(business, [
      { variantId: first.id, quantity: 1 },
      { variantId: other.variants[0].id, quantity: 1 },
    ]);
    await deactivate(business, product.id);
    const current = await getProduct(business, product.id);
    await assertBlocked(business, () => voidMovement(business.admin, sale.id), current);
  });

  it('el cambio se rechaza si el inactivo es el producto del reemplazo', async () => {
    const { business, first } = await setup();
    const other = await createProduct(business);
    const sale = await saleFor(business, first.id);
    const exchange = await exchangeFor(business, sale.id, first.id, other.variants[0].id);
    await deactivate(business, other.id);
    const current = await getProduct(business, other.id);
    await assertBlocked(business, () => voidMovement(business.admin, exchange.id), current);
  });

  it('el alta anulada se puede recuperar, y sus otros movimientos responden PRODUCT_VOIDED', async () => {
    const { business, product, first } = await setup();
    const createId = await lastMovementId(business, 'product_create');
    const movement = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 1 }]);
    assertOk(await voidMovement(business.admin, movement.id));
    assertOk(await voidMovement(business.admin, createId));

    assertError(await restoreMovement(business.admin, movement.id), 409, 'PRODUCT_VOIDED');
    assertError(await patch(business.admin, product.id, { active: true }), 409, 'PRODUCT_VOIDED');
    assert.equal((await getProduct(business, product.id)).creationVoided, true);

    assertOk(await restoreMovement(business.admin, createId));
    const restored = await getProduct(business, product.id);
    assert.equal(restored.active, true);
    assert.equal(restored.creationVoided, false);
  });

  it('reactivar queda como movimiento y después se puede anular lo anterior', async () => {
    const { business, product, first } = await setup();
    const sale = await saleFor(business, first.id);
    const bajaId = await deactivate(business, product.id);

    const res = assertOk(await patch(business.admin, product.id, { active: true }));
    assert.equal(res.active, true);
    assert.equal(res.movement.id, await lastMovementId(business, 'product_edit'));

    assertOk(await voidMovement(business.admin, sale.id));
    assert.equal((await getProduct(business, product.id)).variants[0].stock, 2);
    // La baja ya no es la última edición: se deshace reactivando, no anulándola.
    assertError(await voidMovement(business.admin, bajaId), 409, 'NOT_LATEST_EDIT');
  });

  it('solo admin reactiva, y otro negocio no ve ni toca el producto', async () => {
    const { business, product } = await setup();
    const other = await createBusiness();
    await deactivate(business, product.id);

    assert.equal((await patch(business.seller, product.id, { active: true })).status, 403);
    assert.equal((await patch(other.admin, product.id, { active: true })).status, 404);
    assert.equal((await request(other.admin, 'GET', `/products/${product.id}`)).status, 404);
    const list = assertOk(await request(other.admin, 'GET', '/products?active=false'));
    assert.equal(list.total, 0);
    assert.equal((await getProduct(business, product.id)).active, false);
  });

  it('active=false lista solo las bajas, sin las altas anuladas', async () => {
    const { business, product } = await setup();
    const voidedCreation = await createProduct(business);
    assertOk(await voidMovement(business.admin, await lastMovementId(business, 'product_create')));
    await createProduct(business);
    await deactivate(business, product.id);

    const list = assertOk(await request(business.admin, 'GET', '/products?active=false'));
    assert.deepEqual(list.items.map((p) => p.id), [product.id]);
    assert.equal(list.total, 1);
    assert.ok(!list.items.some((p) => p.id === voidedCreation.id));
  });

  it('productActive distingue baja, reactivación y el resto en historial, detalle, Inicio y producto', async () => {
    const { business, product } = await setup();
    const otherId = await editProduct(business, product.id, { name: 'Remera nueva' });
    const bajaId = await deactivate(business, product.id);
    assertOk(await patch(business.admin, product.id, { active: true }));
    const altaId = await lastMovementId(business, 'product_edit');
    const expected = { [otherId]: null, [bajaId]: false, [altaId]: true };

    const check = (items, label) => {
      for (const [id, value] of Object.entries(expected)) {
        const item = items.find((m) => m.id === Number(id));
        assert.ok(item, `${label}: falta ${id}`);
        assert.equal(item.productActive, value, `${label}: ${id}`);
      }
    };
    check(assertOk(await request(business.admin, 'GET', '/movements')).items, 'historial');
    check(assertOk(await request(business.admin, 'GET', '/dashboard')).recentMovements, 'inicio');
    check((await getProduct(business, product.id)).history, 'producto');
    for (const [id, value] of Object.entries(expected)) {
      assert.equal(assertOk(await request(business.admin, 'GET', `/movements/${id}`)).productActive, value);
    }

    assertOk(await voidMovement(business.admin, altaId));
    const trash = assertOk(await request(business.admin, 'GET', '/movements/trash'));
    assert.equal(trash.items.find((m) => m.id === altaId).productActive, true);
  });
});

describe('stock 0 obligatorio para dejar algo inactivo', () => {
  async function assertStockBlocked(business, run, details) {
    const before = await snapshot(business);
    const error = assertError(await run(), 409, 'STOCK_NOT_ZERO');
    assert.deepEqual(
      error.details.map(({ productId, variantId, stock }) => ({ productId, variantId, stock })),
      details,
    );
    assert.deepEqual(await snapshot(business), before);
  }

  it('no da de baja un producto con stock ni guarda el resto del pedido', async () => {
    const { business, product } = await setup();
    await assertStockBlocked(
      business,
      () => patch(business.admin, product.id, { active: false, name: 'Otro nombre' }),
      [{ productId: product.id, variantId: null, stock: 20 }],
    );
    assert.equal((await getProduct(business, product.id)).name, 'Remera');
  });

  it('no da de baja una variante con stock', async () => {
    const { business, product, first } = await setup();
    await assertStockBlocked(
      business,
      () => patch(business.admin, product.id, { variants: { update: [{ id: first.id, active: false }] } }),
      [{ productId: product.id, variantId: first.id, stock: 10 }],
    );
  });

  it('cuenta el stock final: ajustar a 0 y dar de baja en el mismo pedido se puede', async () => {
    const { business, product, first } = await setup();
    assertOk(
      await patch(business.admin, product.id, {
        variants: { update: [{ id: first.id, active: false, stockAdjustment: -10 }] },
      }),
    );
  });

  it('una variante inactiva con stock también impide dar de baja el producto', async () => {
    const { business, product, first } = await setup();
    await emptyStock(business, product.id);
    assertOk(await patch(business.admin, product.id, { variants: { update: [{ id: first.id, active: false }] } }));
    await pool.query('UPDATE variants SET stock = 4 WHERE id = ?', [first.id]);
    await assertStockBlocked(business, () => patch(business.admin, product.id, { active: false }), [
      { productId: product.id, variantId: null, stock: 4 },
    ]);
  });

  it('no anula la edición que agregó una variante que después recibió una compra', async () => {
    const { business, product } = await setup();
    const editId = await editProduct(business, product.id, {
      variants: { add: [{ valueIds: [business.valueIds[2]], price: '100', cost: '50' }] },
    });
    const added = (await getProduct(business, product.id)).variants.at(-1);
    await purchaseFor(business, added.id);
    await assertStockBlocked(business, () => voidMovement(business.admin, editId), [
      { productId: product.id, variantId: added.id, stock: 3 },
    ]);
  });

  it('no anula una reactivación ni recupera una baja de variante si queda stock', async () => {
    const { business, product, first } = await setup();
    await emptyStock(business, product.id);
    const offId = await editProduct(business, product.id, { variants: { update: [{ id: first.id, active: false }] } });
    assertOk(await voidMovement(business.admin, offId));
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 2 }]);
    await assertStockBlocked(business, () => restoreMovement(business.admin, offId), [
      { productId: product.id, variantId: first.id, stock: 2 },
    ]);

    await deactivate(business, product.id);
    assertOk(await patch(business.admin, product.id, { active: true }));
    const onId = await lastMovementId(business, 'product_edit');
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);
    await assertStockBlocked(business, () => voidMovement(business.admin, onId), [
      { productId: product.id, variantId: null, stock: 5 },
    ]);
  });

  it('compra y baja simultáneas nunca dejan un producto inactivo con stock', async () => {
    const business = await createBusiness();
    for (let round = 0; round < 15; round += 1) {
      const product = await createProduct(business);
      await emptyStock(business, product.id);
      const [first] = product.variants;
      const [purchase, baja] = await Promise.all([
        request(business.admin, 'POST', '/movements/stock-in', {
          reason: 'Compra simultánea',
          items: [{ variantId: first.id, quantity: 1, unitCost: '50' }],
        }),
        patch(business.admin, product.id, { active: false }),
      ]);
      const current = await getProduct(business, product.id);
      if (baja.status === 200) {
        assertError(purchase, 422, 'VARIANT_INACTIVE');
        assert.equal(current.variants[0].stock, 0);
      } else {
        assertError(baja, 409, 'STOCK_NOT_ZERO');
        assert.equal(purchase.status, 201, JSON.stringify(purchase.body));
        assert.equal(current.active, true);
      }
    }
  });
});
