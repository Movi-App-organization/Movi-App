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
  editProduct,
  lastMovementId,
  voidMovement,
  request,
} from './helpers.js';

const stocks = (product) => product.variants.map((v) => v.stock);

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  return { business, product, first, second };
}

async function assertStillActive(business, movementId) {
  const res = await request(business.admin, 'GET', `/movements/${movementId}`);
  assert.equal(res.body.status, 'active');
}

describe('POST /movements/:id/void', () => {
  before(startServer);
  after(stopServer);

  it('anula un stock_in y resta el stock', async () => {
    const { business, product, first, second } = await setup();
    const movement = await stockMovement(business, 'stock-in', [
      { variantId: first.id, quantity: 5 },
      { variantId: second.id, quantity: 3 },
    ]);

    const res = await voidMovement(business.admin, movement.id);

    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'voided');
    assert.equal(res.body.voided.reason, 'Cargado por error');
    assert.equal(res.body.voided.by.id, business.admin.id);
    assert.ok(res.body.voided.at);
    assert.equal(res.body.partial, false);
    assert.deepEqual(res.body.notReverted, []);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);
  });

  it('anula un stock_out y devuelve el stock', async () => {
    const { business, product, first } = await setup();
    const movement = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 4 }]);

    const res = await voidMovement(business.admin, movement.id);

    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);
  });

  it('anula un product_edit: campos, stock y variantes agregadas', async () => {
    const { business, product, first, second } = await setup();
    const movementId = await editProduct(business, product.id, {
      name: 'Remera premium',
      categoryId: business.categoryIds[1],
      active: false,
      variants: {
        update: [
          { id: first.id, price: '150.00', code: 'REM-S', stockAdjustment: -3 },
          { id: second.id, active: false, stockAdjustment: 2 },
        ],
        add: [{ valueIds: [business.valueIds[2]], price: '120.00', initialStock: 6 }],
      },
    });

    const res = await voidMovement(business.admin, movementId);

    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.partial, false);
    const restored = await getProduct(business, product.id);
    assert.equal(restored.name, 'Remera');
    assert.equal(restored.categoryId, business.categoryIds[0]);
    assert.equal(restored.active, true);
    assert.equal(restored.variants[0].price, '100.00');
    assert.equal(restored.variants[0].code, first.code);
    assert.equal(restored.variants[1].active, true);
    // La variante agregada sigue existiendo, inactiva y sin el stock inicial.
    assert.equal(restored.variants.length, 3);
    assert.equal(restored.variants[2].active, false);
    assert.deepEqual(stocks(restored), [10, 10, 0]);
  });

  it('restaura códigos que pasaron de una variante a otra en la misma edición', async () => {
    const { business, product, first, second } = await setup();
    const movementId = await editProduct(business, product.id, {
      variants: {
        update: [
          { id: first.id, code: 'NUEVO' },
          { id: second.id, code: first.code },
        ],
      },
    });

    const res = await voidMovement(business.admin, movementId);

    assert.equal(res.status, 200, JSON.stringify(res.body));
    const restored = await getProduct(business, product.id);
    assert.deepEqual(
      restored.variants.map((v) => v.code),
      [first.code, second.code],
    );
  });

  it('rechaza con la lista completa si el stock quedaría negativo, sin aplicar nada', async () => {
    const { business, product, first, second } = await setup();
    const movement = await stockMovement(business, 'stock-in', [
      { variantId: first.id, quantity: 5 },
      { variantId: second.id, quantity: 5 },
    ]);
    await stockMovement(business, 'stock-out', [
      { variantId: first.id, quantity: 12 },
      { variantId: second.id, quantity: 14 },
    ]);

    const res = await voidMovement(business.admin, movement.id);

    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.error.code, 'INSUFFICIENT_STOCK');
    assert.deepEqual(res.body.error.details.insufficientStock, [
      { variantId: first.id, available: 3, requested: 5 },
      { variantId: second.id, available: 1, requested: 5 },
    ]);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [3, 1]);
    await assertStillActive(business, movement.id);
  });

  it('rechaza una doble anulación sin revertir dos veces', async () => {
    const { business, product, first } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);
    assert.equal((await voidMovement(business.admin, movement.id)).status, 200);

    const res = await voidMovement(business.admin, movement.id);

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'ALREADY_VOIDED');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);
  });

  it('exige un motivo', async () => {
    const { business, first } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    for (const body of [{}, { reason: '' }, { reason: '   ' }]) {
      const res = await voidMovement(business.admin, movement.id, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    }
    await assertStillActive(business, movement.id);
  });

  it('responde 404 para un movimiento de otro negocio', async () => {
    const { business, first } = await setup();
    const other = await createBusiness();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    const res = await voidMovement(other.admin, movement.id);

    assert.equal(res.status, 404);
    await assertStillActive(business, movement.id);
  });

  it('rechaza un product_edit si una edición posterior cambió los campos', async () => {
    const { business, product, first } = await setup();
    const movementId = await editProduct(business, product.id, {
      name: 'Nombre A',
      variants: { update: [{ id: first.id, price: '150.00', active: false, stockAdjustment: 5 }] },
    });
    await editProduct(business, product.id, {
      name: 'Nombre B',
      variants: { update: [{ id: first.id, price: '200.00', active: true }] },
    });

    const res = await voidMovement(business.admin, movementId);

    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.error.code, 'EDIT_CONFLICT');
    assert.deepEqual(res.body.error.details.conflicts.map((c) => `${c.entity}.${c.field}`).sort(), [
      'product.name',
      'variant.active',
      'variant.price',
    ]);
    const current = await getProduct(business, product.id);
    assert.equal(current.name, 'Nombre B');
    assert.equal(current.variants[0].price, '200.00');
    assert.equal(current.variants[0].stock, 15);
    await assertStillActive(business, movementId);
  });

  it('en una edición sin "before" revierte el stock y avisa lo que no revirtió', async () => {
    const { business, product, first } = await setup();
    const movementId = await editProduct(business, product.id, {
      name: 'Nombre nuevo',
      variants: { update: [{ id: first.id, price: '150.00', stockAdjustment: 5 }] },
    });
    // Simula una edición vieja: se guardó solo el valor nuevo.
    await pool.query(`UPDATE movements SET details = JSON_REMOVE(details, ?, ?) WHERE id = ?`, [
      '$.changes.name.before',
      '$.variantsUpdated[0].changes.price.before',
      movementId,
    ]);

    const res = await voidMovement(business.admin, movementId);

    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.partial, true);
    assert.deepEqual(res.body.notReverted, [
      { entity: 'product', id: product.id, field: 'name' },
      { entity: 'variant', id: first.id, field: 'price' },
    ]);
    const current = await getProduct(business, product.id);
    assert.equal(current.name, 'Nombre nuevo');
    assert.equal(current.variants[0].price, '150.00');
    assert.equal(current.variants[0].stock, 10);
  });

  it('un seller puede anular un stock_in', async () => {
    const { business, first } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    const res = await voidMovement(business.seller, movement.id);

    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.voided.by.id, business.seller.id);
  });

  it('un seller no puede anular un stock_out ni un product_edit', async () => {
    const { business, product, first } = await setup();
    const stockOut = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 1 }]);
    const editId = await editProduct(business, product.id, { name: 'Otro nombre' });

    for (const movementId of [stockOut.id, editId]) {
      const res = await voidMovement(business.seller, movementId);
      assert.equal(res.status, 403, JSON.stringify(res.body));
      await assertStillActive(business, movementId);
    }
  });

  it('rechaza los tipos todavía no soportados', async () => {
    const { business } = await setup();
    const movementId = await lastMovementId(business, 'product_create');

    const res = await voidMovement(business.admin, movementId);

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'VOID_NOT_SUPPORTED');
    await assertStillActive(business, movementId);
  });
});
