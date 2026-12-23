import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  editProduct,
  stockMovement,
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

// Producto con S y M: 10 unidades cada una, precio 100.00 y costo 50.00.
async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const stockIn = (items) => stockMovement(business, 'stock-in', items);
  const state = async () =>
    (await getProduct(business, product.id)).variants.map(({ stock, cost, price }) => ({ stock, cost, price }));
  const detail = async (id) => ok(await request(business.admin, 'GET', `/movements/${id}`));
  return { business, product, first, second, stockIn, state, detail };
}

const untouched = { stock: 10, cost: '50.00', price: '100.00' };

describe('costo y precio en el ingreso', () => {
  it('toma el último costo para todo el stock, y el ingreso anterior conserva el suyo', async () => {
    const { first, stockIn, state, detail } = await setup();
    const older = await stockIn([{ variantId: first.id, quantity: 1, unitCost: 1000 }]);
    await pool.query('UPDATE variants SET stock = 10 WHERE id = ?', [first.id]);
    await stockIn([{ variantId: first.id, quantity: 10, unitCost: 1400 }]);

    assert.deepEqual((await state())[0], { stock: 20, cost: '1400.00', price: '100.00' });
    assert.equal((await detail(older.id)).lines[0].unitCost, '1000.00');
  });

  it('con precio nuevo lo actualiza; sin precio, no cambia', async () => {
    const { first, second, stockIn, state } = await setup();
    await stockIn([
      { variantId: first.id, quantity: 1, unitCost: 60, price: '150' },
      { variantId: second.id, quantity: 1, unitCost: 60 },
    ]);
    assert.deepEqual(await state(), [
      { stock: 11, cost: '60.00', price: '150.00' },
      { stock: 11, cost: '60.00', price: '100.00' },
    ]);
  });

  it('sin costo, con centavos o negativo: 400, y no cambian stock, costo ni precio', async () => {
    const { business, first, state } = await setup();
    for (const extra of [{}, { unitCost: '60.5' }, { unitCost: -1 }, { unitCost: 60, price: '10.5' }]) {
      const res = await request(business.admin, 'POST', '/movements/stock-in', {
        items: [{ variantId: first.id, quantity: 1, ...extra }],
      });
      assert.equal(res.status, 400, JSON.stringify(extra));
    }
    assert.deepEqual((await state())[0], untouched);
  });

  it('el detalle devuelve subtotal por línea, total, y costo y precio anteriores', async () => {
    const { first, second, stockIn, detail } = await setup();
    const movement = await stockIn([
      { variantId: first.id, quantity: 3, unitCost: 70, price: 120 },
      { variantId: second.id, quantity: 2, unitCost: 80 },
    ]);
    const body = await detail(movement.id);
    assert.equal(body.totalCost, '370.00');
    assert.deepEqual(
      body.lines.map((l) => [l.unitCost, l.subtotalCost, l.costBefore, l.priceBefore, l.priceAfter]),
      [
        ['70.00', '210.00', '50.00', '100.00', '120.00'],
        ['80.00', '160.00', '50.00', '100.00', '100.00'],
      ],
    );
  });

  it('anular vuelve stock, costo y precio, y recuperar los aplica otra vez', async () => {
    const { business, first, stockIn, state } = await setup();
    const movement = await stockIn([{ variantId: first.id, quantity: 5, unitCost: 70, price: 120 }]);

    const voided = ok(await voidMovement(business.admin, movement.id));
    assert.deepEqual([voided.partial, voided.notReverted], [false, []]);
    assert.deepEqual((await state())[0], untouched);

    const restored = ok(await restoreMovement(business.admin, movement.id));
    assert.deepEqual([restored.partial, restored.notReverted], [false, []]);
    assert.deepEqual((await state())[0], { stock: 15, cost: '70.00', price: '120.00' });
  });

  it('si el costo o el precio cambiaron después, anular y recuperar dejan los actuales y lo informan', async () => {
    const { business, product, first, stockIn, state } = await setup();
    const movement = await stockIn([{ variantId: first.id, quantity: 5, unitCost: 70, price: 120 }]);
    await editProduct(business, product.id, { variants: { update: [{ id: first.id, cost: 90, price: 130 }] } });
    const notReverted = [
      { entity: 'variant', id: first.id, field: 'price' },
      { entity: 'variant', id: first.id, field: 'cost' },
    ];

    const voided = ok(await voidMovement(business.admin, movement.id));
    assert.deepEqual([voided.partial, voided.notReverted], [true, notReverted]);
    assert.deepEqual((await state())[0], { stock: 10, cost: '90.00', price: '130.00' });

    const restored = ok(await restoreMovement(business.admin, movement.id));
    assert.deepEqual([restored.partial, restored.notReverted], [true, notReverted]);
    assert.deepEqual((await state())[0], { stock: 15, cost: '90.00', price: '130.00' });
  });

  it('un ingreso viejo, sin costo guardado, se ve y se anula sin errores', async () => {
    const { business, first, stockIn, state, detail } = await setup();
    const movement = await stockIn([{ variantId: first.id, quantity: 5, unitCost: 50 }]);
    // Así quedaban los ingresos anteriores: sin unit_price y sin details.variantsUpdated.
    await pool.query('UPDATE movement_items SET unit_price = NULL WHERE movement_id = ?', [movement.id]);
    await pool.query("UPDATE movements SET details = JSON_REMOVE(details, '$.variantsUpdated') WHERE id = ?", [movement.id]);

    const body = await detail(movement.id);
    assert.equal(body.totalCost, null);
    const [line] = body.lines;
    assert.deepEqual(
      [line.unitCost, line.subtotalCost, line.costBefore, line.priceBefore, line.priceAfter],
      [null, null, null, null, null],
    );
    ok(await voidMovement(business.admin, movement.id));
    assert.deepEqual((await state())[0], untouched);
  });

  it('un negocio no puede ingresar variantes de otro', async () => {
    const mine = await setup();
    const other = await setup();
    const res = await request(mine.business.admin, 'POST', '/movements/stock-in', {
      items: [{ variantId: other.first.id, quantity: 1, unitCost: 60, price: 10 }],
    });
    assert.equal(res.status, 422, JSON.stringify(res.body));
    assert.deepEqual((await other.state())[0], untouched);
  });
});
