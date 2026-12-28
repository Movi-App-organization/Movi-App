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
  restoreMovement,
  request,
} from './helpers.js';

const stocks = (product) => product.variants.map((v) => v.stock);
const actives = (product) => product.variants.map((v) => v.active);

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const createId = await lastMovementId(business, 'product_create');
  return { business, product, first, second, createId };
}

function assertOk(res) {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code);
}

async function getMovement(business, movementId) {
  return assertOk(await request(business.admin, 'GET', `/movements/${movementId}`));
}

describe('anulación y recuperación de movimientos', () => {
  before(startServer);
  after(stopServer);

  it('anula y recupera un stock_in', async () => {
    const { business, product, first, second } = await setup();
    const movement = await stockMovement(business, 'stock-in', [
      { variantId: first.id, quantity: 5 },
      { variantId: second.id, quantity: 3 },
    ]);

    const voided = assertOk(await voidMovement(business.admin, movement.id));
    assert.equal(voided.status, 'voided');
    assert.equal(voided.voided.reason, 'Cargado por error');
    assert.equal(voided.voided.by.id, business.admin.id);
    assert.ok(voided.voided.at);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);

    const restored = assertOk(await restoreMovement(business.admin, movement.id));
    assert.equal(restored.status, 'active');
    assert.equal(restored.voided, null);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [15, 13]);
  });

  it('anula y recupera un stock_out', async () => {
    const { business, product, first } = await setup();
    const movement = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 4 }]);

    assertOk(await voidMovement(business.admin, movement.id));
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);

    assertOk(await restoreMovement(business.admin, movement.id));
    assert.deepEqual(stocks(await getProduct(business, product.id)), [6, 10]);
  });

  it('anula y recupera un product_create', async () => {
    const { business, product, createId } = await setup();

    assertOk(await voidMovement(business.admin, createId));
    const voided = await getProduct(business, product.id);
    assert.equal(voided.active, false);
    assert.deepEqual(actives(voided), [false, false]);
    // El alta no cargó stock, así que anularla no descuenta ninguno.
    assert.deepEqual(stocks(voided), [10, 10]);

    assertOk(await restoreMovement(business.admin, createId));
    const restored = await getProduct(business, product.id);
    assert.equal(restored.active, true);
    assert.deepEqual(actives(restored), [true, true]);
    assert.deepEqual(stocks(restored), [10, 10]);
  });

  it('anula y recupera un product_edit: campos, stock y variantes agregadas', async () => {
    const { business, product, first, second } = await setup();
    const movementId = await editProduct(business, product.id, {
      name: 'Remera premium',
      categoryId: business.categoryIds[1],
      variants: {
        update: [
          // A propósito en orden inverso al de los ids. Para desactivarse tiene que quedar en 0.
          { id: second.id, active: false, stockAdjustment: -10 },
          { id: first.id, price: '150.00', stockAdjustment: 3 },
        ],
        add: [{ valueIds: [business.valueIds[2]], price: '120.00', cost: '50' }],
      },
    });
    const edited = await getProduct(business, product.id);

    const voided = assertOk(await voidMovement(business.admin, movementId));
    assert.equal(voided.partial, false);
    assert.deepEqual(voided.notReverted, []);
    const reverted = await getProduct(business, product.id);
    assert.equal(reverted.name, 'Remera');
    assert.equal(reverted.categoryId, business.categoryIds[0]);
    assert.equal(reverted.active, true);
    assert.equal(reverted.variants[0].price, '100.00');
    assert.equal(reverted.variants[0].code, first.code);
    // La variante agregada sigue existiendo, inactiva y sin su stock inicial.
    assert.deepEqual(actives(reverted), [true, true, false]);
    assert.deepEqual(stocks(reverted), [10, 10, 0]);

    assertOk(await restoreMovement(business.admin, movementId));
    assert.deepEqual(await getProduct(business, product.id), edited);
  });

  it('restaura códigos que pasaron de una variante a otra en una edición antigua', async () => {
    // La API ya no edita códigos, pero hay ediciones viejas con cambios de código: se arman a mano.
    const { business, product, first, second } = await setup();
    await pool.query('UPDATE variants SET code = ? WHERE id = ?', ['NUEVO', first.id]);
    await pool.query('UPDATE variants SET code = ? WHERE id = ?', [first.code, second.id]);
    const details = {
      productId: product.id,
      changes: {},
      variantsUpdated: [
        { variantId: first.id, changes: { code: { before: first.code, after: 'NUEVO' } } },
        { variantId: second.id, changes: { code: { before: second.code, after: first.code } } },
      ],
      variantsAdded: [],
      stockChanges: [],
    };
    const [result] = await pool.query(
      "INSERT INTO movements (business_id, user_id, type, reason, details) VALUES (?, ?, 'product_edit', 'Edición antigua', ?)",
      [business.id, business.admin.id, JSON.stringify(details)],
    );
    const movementId = result.insertId;
    const codes = async () => (await getProduct(business, product.id)).variants.map((v) => v.code);

    assertOk(await voidMovement(business.admin, movementId));
    assert.deepEqual(await codes(), [first.code, second.code]);

    assertOk(await restoreMovement(business.admin, movementId));
    assert.deepEqual(await codes(), ['NUEVO', first.code]);
  });

  it('no anula un stock_in si ese stock ya se usó, y no cambia nada', async () => {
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

    assertError(res, 409, 'INSUFFICIENT_STOCK');
    assert.deepEqual(res.body.error.details, [
      { variantId: first.id, name: 'Remera · S', available: 3, requested: 5 },
      { variantId: second.id, name: 'Remera · M', available: 1, requested: 5 },
    ]);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [3, 1]);
    const current = await getMovement(business, movement.id);
    assert.equal(current.status, 'active');
    assert.deepEqual(current.audit, []);
  });

  it('no recupera un stock_out si no alcanza el stock, y no cambia nada', async () => {
    const { business, product, first } = await setup();
    const movement = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 8 }]);
    assertOk(await voidMovement(business.admin, movement.id));
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 5 }]);

    const res = await restoreMovement(business.admin, movement.id);

    assertError(res, 409, 'INSUFFICIENT_STOCK');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [5, 10]);
    const current = await getMovement(business, movement.id);
    assert.equal(current.status, 'voided');
    assert.equal(current.audit.length, 1);
  });

  it('rechaza una doble anulación y recuperar un movimiento activo', async () => {
    const { business, product, first } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    assertError(await restoreMovement(business.admin, movement.id), 409, 'NOT_VOIDED');
    assertOk(await voidMovement(business.admin, movement.id));
    assertError(await voidMovement(business.admin, movement.id), 409, 'ALREADY_VOIDED');

    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);
  });

  it('exige motivo para anular; para recuperar es opcional pero no puede ser vacío', async () => {
    const { business, first } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    for (const body of [{}, { reason: '' }, { reason: '   ' }]) {
      assertError(await voidMovement(business.admin, movement.id, body), 400, 'VALIDATION_ERROR');
    }
    assert.equal((await getMovement(business, movement.id)).status, 'active');

    assertOk(await voidMovement(business.admin, movement.id));
    assertError(await restoreMovement(business.admin, movement.id, { reason: '' }), 400, 'VALIDATION_ERROR');
    assertOk(await restoreMovement(business.admin, movement.id, {}));
  });

  it('responde 404 para un movimiento de otro negocio', async () => {
    const { business, first } = await setup();
    const other = await createBusiness();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    assertError(await voidMovement(other.admin, movement.id), 404, 'NOT_FOUND');
    assertOk(await voidMovement(business.admin, movement.id));
    assertError(await restoreMovement(other.admin, movement.id), 404, 'NOT_FOUND');
  });

  it('un seller no puede anular ni recuperar', async () => {
    const { business, first } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    assertError(await voidMovement(business.seller, movement.id), 403, 'FORBIDDEN');
    assertOk(await voidMovement(business.admin, movement.id));
    assertError(await restoreMovement(business.seller, movement.id), 403, 'FORBIDDEN');
  });

  it('no anula un product_create si el producto tiene otros movimientos activos', async () => {
    const { business, product, first, createId } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    assertError(await voidMovement(business.admin, createId), 409, 'PRODUCT_IN_USE');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [15, 10]);

    // Una edición sin items (solo el nombre) también cuenta.
    assertOk(await voidMovement(business.admin, movement.id));
    const editId = await editProduct(business, product.id, { name: 'Otro nombre' });
    assertError(await voidMovement(business.admin, createId), 409, 'PRODUCT_IN_USE');

    assertOk(await voidMovement(business.admin, editId));
    assertOk(await voidMovement(business.admin, createId));
  });

  it('no recupera movimientos de un producto cuya creación está anulada', async () => {
    const { business, product, first, createId } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);
    const editId = await editProduct(business, product.id, { name: 'Otro nombre' });
    for (const id of [editId, movement.id, createId]) {
      assertOk(await voidMovement(business.admin, id));
    }

    assertError(await restoreMovement(business.admin, movement.id), 409, 'PRODUCT_VOIDED');
    assertError(await restoreMovement(business.admin, editId), 409, 'PRODUCT_VOIDED');
    // El alta no cargó stock, así que anularla no descuenta ninguno.
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);

    assertOk(await restoreMovement(business.admin, createId));
    assertOk(await restoreMovement(business.admin, movement.id));
    assertOk(await restoreMovement(business.admin, editId));
  });

  it('solo anula o recupera la última edición activa del producto', async () => {
    const { business, product } = await setup();
    const olderId = await editProduct(business, product.id, { name: 'Nombre A' });
    const newerId = await editProduct(business, product.id, { name: 'Nombre B' });

    assertError(await voidMovement(business.admin, olderId), 409, 'NOT_LATEST_EDIT');
    assert.equal((await getProduct(business, product.id)).name, 'Nombre B');

    assertOk(await voidMovement(business.admin, newerId));
    await editProduct(business, product.id, { name: 'Nombre C' });
    assertError(await restoreMovement(business.admin, newerId), 409, 'NOT_LATEST_EDIT');
    assert.equal((await getProduct(business, product.id)).name, 'Nombre C');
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

    const res = assertOk(await voidMovement(business.admin, movementId));

    assert.equal(res.partial, true);
    assert.deepEqual(res.notReverted, [
      { entity: 'product', id: product.id, field: 'name' },
      { entity: 'variant', id: first.id, field: 'price' },
    ]);
    const current = await getProduct(business, product.id);
    assert.equal(current.name, 'Nombre nuevo');
    assert.equal(current.variants[0].price, '150.00');
    assert.equal(current.variants[0].stock, 10);
  });

  it('guarda en audit quién anuló y quién recuperó', async () => {
    const { business, first } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);

    assertOk(await voidMovement(business.admin, movement.id, { reason: 'Duplicado' }));
    assertOk(await restoreMovement(business.admin, movement.id, { reason: 'No era duplicado' }));
    assertOk(await voidMovement(business.admin, movement.id, { reason: 'Sí lo era' }));
    assertOk(await restoreMovement(business.admin, movement.id));

    const { audit, details } = await getMovement(business, movement.id);
    assert.deepEqual(
      audit.map((entry) => [entry.action, entry.reason, entry.by.id]),
      [
        ['void', 'Duplicado', business.admin.id],
        ['restore', 'No era duplicado', business.admin.id],
        ['void', 'Sí lo era', business.admin.id],
        ['restore', null, business.admin.id],
      ],
    );
    assert.ok(audit.every((entry) => entry.at && entry.by.name === 'admin'));
    // La auditoría no pisa el resto de details.
    assert.equal(details.stockChanges.length, 1);
  });

  it('la papelera lista solo los anulados del negocio, con quién, cuándo y por qué', async () => {
    const { business, first } = await setup();
    const voided = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1 }]);
    assertOk(await voidMovement(business.admin, voided.id));

    const other = await setup();
    assertOk(await voidMovement(other.business.admin, other.createId));

    // Que responda 200 con esta forma confirma además que /trash no cae en /:id.
    const trash = assertOk(await request(business.admin, 'GET', '/movements/trash'));
    assert.equal(trash.total, 1);
    assert.equal(trash.page, 1);
    assert.equal(trash.limit, 20);
    assert.equal(trash.items[0].id, voided.id);
    assert.equal(trash.items[0].voided.reason, 'Cargado por error');
    assert.equal(trash.items[0].voided.by.id, business.admin.id);
    assert.ok(trash.items[0].voided.at);

    // La papelera es solo de admin (decisión 9).
    assertError(await request(business.seller, 'GET', '/movements/trash'), 403, 'FORBIDDEN');

    const filtered = assertOk(await request(business.admin, 'GET', '/movements/trash?type=stock_out'));
    assert.equal(filtered.total, 0);
  });
});
