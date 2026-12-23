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

  // Anula o recupera y devuelve [valor de `field` en la variante, notReverted].
  const change = (ctx, action, movementId, field = 'cost', index = 0) => async () => {
    const run = action === 'void' ? voidMovement : restoreMovement;
    const body = ok(await run(ctx.business.admin, movementId));
    return [(await ctx.state())[index][field], body.notReverted];
  };
  const check = async (ctx, action, movement, expected, field, index) =>
    assert.deepEqual(await change(ctx, action, movement.id ?? movement, field, index)(), expected);
  const informed = (variant, field = 'cost') => [{ entity: 'variant', id: variant.id, field }];
  const enter = (ctx, unitCost, extra = {}) => ctx.stockIn([{ variantId: ctx.first.id, quantity: 1, unitCost, ...extra }]);

  it('dos ingresos con el mismo costo: anular el primero deja el del segundo', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 70);
    const b = await enter(ctx, 70);
    await check(ctx, 'void', a, ['70.00', informed(ctx.first)]);
    await check(ctx, 'void', b, ['50.00', []]);
  });

  it('anular en desorden no deja el costo de un ingreso anulado', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 70);
    const b = await enter(ctx, 90);
    await check(ctx, 'void', a, ['90.00', informed(ctx.first)]);
    await check(ctx, 'void', b, ['50.00', []]);
  });

  it('anular en orden inverso vuelve paso a paso', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 70);
    const b = await enter(ctx, 90);
    await check(ctx, 'void', b, ['70.00', []]);
    await check(ctx, 'void', a, ['50.00', []]);
  });

  it('recuperar en desorden respeta el ingreso más nuevo', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 70);
    const b = await enter(ctx, 90);
    await check(ctx, 'void', b, ['70.00', []]);
    await check(ctx, 'void', a, ['50.00', []]);
    await check(ctx, 'restore', b, ['90.00', []]);
    await check(ctx, 'restore', a, ['90.00', informed(ctx.first)]);
  });

  it('edición y después ingreso: al anular los dos vuelve al original', async () => {
    const ctx = await setup();
    const editId = await editProduct(ctx.business, ctx.product.id, {
      variants: { update: [{ id: ctx.first.id, cost: 80 }] },
    });
    const ingreso = await enter(ctx, 90);
    await check(ctx, 'void', editId, ['90.00', informed(ctx.first)]);
    await check(ctx, 'void', ingreso, ['50.00', []]);
  });

  it('un ingreso sin precio también fija el precio que había', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 50, { price: 120 });
    const b = await enter(ctx, 50);
    await check(ctx, 'void', a, ['120.00', informed(ctx.first, 'price')], 'price');
    await check(ctx, 'void', b, ['100.00', []], 'price');
  });

  it('un ingreso que manda el mismo precio que había lo fija', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 50, { price: 120 });
    const b = await enter(ctx, 50, { price: 120 });
    await check(ctx, 'void', a, ['120.00', informed(ctx.first, 'price')], 'price');
    await check(ctx, 'void', b, ['100.00', []], 'price');
  });

  it('con una edición posterior, anular un ingreso deja el precio de la edición', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 50, { price: 120 });
    const b = await enter(ctx, 50);
    const editId = await editProduct(ctx.business, ctx.product.id, {
      variants: { update: [{ id: ctx.first.id, price: 150 }] },
    });
    await check(ctx, 'void', a, ['150.00', informed(ctx.first, 'price')], 'price');
    await check(ctx, 'restore', a, ['150.00', informed(ctx.first, 'price')], 'price');
    await check(ctx, 'void', b, ['150.00', []], 'price');
    await check(ctx, 'restore', b, ['150.00', []], 'price');
    await check(ctx, 'void', editId, ['120.00', []], 'price');
  });

  it('ingreso, edición de precio e ingreso: anular del último al primero vuelve hasta el alta', async () => {
    const business = await createBusiness();
    const created = ok(
      await request(business.admin, 'POST', '/products', {
        name: 'Campera',
        categoryId: business.categoryIds[0],
        variants: [{ valueIds: [business.valueIds[0]], price: 2000, cost: 1000 }],
      }),
      201,
    );
    const variantId = created.variants[0].id;
    const enterStock = (unitCost, price) => stockMovement(business, 'stock-in', [{ variantId, quantity: 1, unitCost, price }]);
    const values = async () => {
      const [variant] = (await getProduct(business, created.id)).variants;
      return [variant.cost, variant.price];
    };

    const a = await enterStock(1200, 2500);
    const editId = await editProduct(business, created.id, { variants: { update: [{ id: variantId, price: 2800 }] } });
    const b = await enterStock(1400, 3000);
    assert.deepEqual(await values(), ['1400.00', '3000.00']);

    ok(await voidMovement(business.admin, b.id));
    assert.deepEqual(await values(), ['1200.00', '2800.00']);
    ok(await voidMovement(business.admin, editId));
    assert.deepEqual(await values(), ['1200.00', '2500.00']);
    ok(await voidMovement(business.admin, a.id));
    assert.deepEqual(await values(), ['1000.00', '2000.00']);
  });

  it('anular un ingreso mientras entra otro: queda el costo del nuevo y el stock cierra', async () => {
    for (let round = 0; round < 10; round += 1) {
      const { business, first, stockIn, state } = await setup();
      const a = await stockIn([{ variantId: first.id, quantity: 5, unitCost: 1200 }]);

      const [voided, entered] = await Promise.all([
        voidMovement(business.admin, a.id),
        request(business.admin, 'POST', '/movements/stock-in', {
          items: [{ variantId: first.id, quantity: 3, unitCost: 1400 }],
        }),
      ]);

      ok(voided);
      ok(entered, 201);
      const { cost, stock } = (await state())[0];
      assert.deepEqual([cost, stock], ['1400.00', 13], `ronda ${round}`);
    }
  });

  it('dos ingresos con el costo que ya tenía: anular el primero no informa nada', async () => {
    const ctx = await setup();
    const a = await enter(ctx, 50);
    await enter(ctx, 50);
    await check(ctx, 'void', a, ['50.00', []]);
  });

  it('con dos variantes, solo se conserva la que tiene un ingreso posterior', async () => {
    const ctx = await setup();
    const a = await ctx.stockIn([
      { variantId: ctx.first.id, quantity: 1, unitCost: 70 },
      { variantId: ctx.second.id, quantity: 1, unitCost: 70 },
    ]);
    await ctx.stockIn([{ variantId: ctx.second.id, quantity: 1, unitCost: 90 }]);
    await check(ctx, 'void', a, ['50.00', informed(ctx.second)]);
    assert.equal((await ctx.state())[1].cost, '90.00');
  });

  it('los movimientos de otro negocio no influyen', async () => {
    const ctx = await setup();
    const other = await setup();
    const a = await enter(ctx, 70);
    await enter(other, 90);
    // Edición posterior de otro negocio que nombra este producto y esta variante.
    const details = {
      productId: ctx.product.id,
      variantsUpdated: [{ variantId: ctx.first.id, changes: { cost: { before: '70.00', after: '99.00' } } }],
    };
    await pool.query(
      "INSERT INTO movements (business_id, user_id, type, reason, details) VALUES (?, ?, 'product_edit', 'Ajena', ?)",
      [other.business.id, other.business.admin.id, JSON.stringify(details)],
    );
    await check(ctx, 'void', a, ['50.00', []]);
  });
});
