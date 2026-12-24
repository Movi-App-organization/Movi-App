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

const shipping = (amount) => [{ concept: 'Envío', amount }];

// Producto con S y M: 10 unidades cada una, precio 100.00 y costo 50.00.
async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const post = (items, extraCosts) =>
    request(business.admin, 'POST', '/movements/stock-in', { items, ...(extraCosts ? { extraCosts } : {}) });
  const buy = async (items, extraCosts) => ok(await post(items, extraCosts), 201);
  const one = (unitCost, extraCosts, variant = first) =>
    buy([{ variantId: variant.id, quantity: 1, unitCost }], extraCosts);
  const detail = async (id) => ok(await request(business.admin, 'GET', `/movements/${id}`));
  const variants = async () => (await getProduct(business, product.id)).variants;
  const cost = async () => (await variants())[0].cost;
  const search = async (user = business.admin) => ok(await request(user, 'GET', '/variants?q=remera'));
  const byCode = async (user = business.admin) => ok(await request(user, 'GET', `/variants/by-code/${first.code}`));
  const purchaseCosts = async () => [
    (await search()).find((v) => v.variantId === first.id).purchaseCost,
    (await byCode()).variant.purchaseCost,
  ];
  return { business, product, first, second, post, buy, one, detail, variants, cost, search, byCode, purchaseCosts };
}

// Todo lo que una compra rechazada no puede tocar.
async function snapshot({ business, variants }) {
  const count = async (table) => {
    const [rows] = await pool.query(`SELECT COUNT(*) AS n FROM ${table} WHERE business_id = ?`, [business.id]);
    return Number(rows[0].n);
  };
  return {
    variants: (await variants()).map(({ stock, cost, price }) => ({ stock, cost, price })),
    movements: await count('movements'),
    purchases: await count('purchases'),
    extras: await count('purchase_extra_costs'),
  };
}

const purchaseRow = async (movementId) => {
  const [rows] = await pool.query(
    'SELECT goods_total, paid_amount, payment_status, supplier_name FROM purchases WHERE movement_id = ?',
    [movementId],
  );
  return rows;
};

describe('costos adicionales de la compra', () => {
  it('el adicional por unidad se redondea al múltiplo de $50 más cercano, y el empate sube', async () => {
    const { extraPerUnitCents } = await import('../src/utils/purchase-costs.js');
    const cases = [
      [22000, 3, 7350],
      [570, 1, 550],
      [570, 3, 200],
      [7320, 1, 7300],
      [25, 1, 50],
      [500, 30, 0],
      [0, 5, 0],
    ];
    for (const [pesos, units, expected] of cases) {
      assert.equal(extraPerUnitCents(pesos * 100, units), expected * 100, `${pesos}/${units}`);
    }
  });

  it('3 unidades a 10000 con 10000 y 12000 de adicionales: costo final 17350 y total real 52000', async () => {
    const { business, first, buy, detail, cost } = await setup();
    const extraCosts = [
      { concept: '  Envío  ', amount: 10000 },
      { concept: 'Embalaje', amount: '12000' },
    ];
    const movement = await buy([{ variantId: first.id, quantity: 3, unitCost: 10000 }], extraCosts);

    assert.equal(movement.ref, `C-${String(movement.id).padStart(4, '0')}`);
    assert.equal(movement.details.extraPerUnit, '7350.00');
    assert.equal(await cost(), '17350.00');

    const [items] = await pool.query('SELECT unit_price FROM movement_items WHERE movement_id = ?', [movement.id]);
    assert.deepEqual(items.map((item) => item.unit_price), ['10000.00']);
    assert.deepEqual(await purchaseRow(movement.id), [
      { goods_total: '30000.00', paid_amount: '0.00', payment_status: 'pending', supplier_name: null },
    ]);

    const body = await detail(movement.id);
    assert.deepEqual(body.extraCosts.map(({ concept, amount }) => ({ concept, amount })), [
      { concept: 'Envío', amount: '10000.00' },
      { concept: 'Embalaje', amount: '12000.00' },
    ]);
    assert.deepEqual(
      [body.totalCost, body.extraTotal, body.extraPerUnit, body.purchaseTotal],
      ['30000.00', '22000.00', '7350.00', '52000.00'],
    );
    const [line] = body.lines;
    assert.deepEqual(
      [line.unitCost, line.subtotalCost, line.finalCost, line.finalSubtotal],
      ['10000.00', '30000.00', '17350.00', '52050.00'],
    );
    assert.equal((await getProduct(business, movement.items[0].productId)).variants[0].cost, '17350.00');
  });

  it('con varios productos el reparto usa el total de unidades y todos suman el mismo adicional', async () => {
    const { first, second, buy, detail, variants } = await setup();
    const movement = await buy(
      [
        { variantId: first.id, quantity: 2, unitCost: 1000 },
        { variantId: second.id, quantity: 3, unitCost: 2000 },
      ],
      shipping(1000),
    );

    assert.deepEqual((await variants()).map((v) => v.cost), ['1200.00', '2200.00']);
    const body = await detail(movement.id);
    assert.deepEqual(body.lines.map((l) => [l.finalCost, l.finalSubtotal]), [
      ['1200.00', '2400.00'],
      ['2200.00', '6600.00'],
    ]);
    assert.deepEqual([body.totalCost, body.purchaseTotal], ['8000.00', '9000.00']);
  });

  it('los adicionales no se acumulan entre compras, y anular o recuperar usa el costo final', async () => {
    const { business, one, detail, cost } = await setup();
    const purchases = [];
    for (const [amount, expected] of [
      [500, '10500.00'],
      [570, '10550.00'],
      [300, '10300.00'],
    ]) {
      purchases.push({ movement: await one(10000, shipping(amount)), expected });
      assert.equal(await cost(), expected);
    }
    for (const { movement, expected } of purchases) {
      const [line] = (await detail(movement.id)).lines;
      assert.deepEqual([line.unitCost, line.finalCost], ['10000.00', expected]);
    }

    const third = purchases[2].movement;
    ok(await voidMovement(business.admin, third.id));
    assert.equal(await cost(), '10550.00');
    ok(await restoreMovement(business.admin, third.id));
    assert.equal(await cost(), '10300.00');
  });

  it('purchaseCost es el último costo de compra activo, sin adicionales; sin compras, el del alta', async () => {
    const { business, one, cost, purchaseCosts } = await setup();
    assert.deepEqual(await purchaseCosts(), ['50.00', '50.00']);

    await one(9000, shipping(500));
    const last = await one(10000, shipping(570));
    assert.equal(await cost(), '10550.00');
    assert.deepEqual(await purchaseCosts(), ['10000.00', '10000.00']);

    ok(await voidMovement(business.admin, last.id));
    assert.deepEqual(await purchaseCosts(), ['9000.00', '9000.00']);
  });

  it('sin extraCosts o con [] el costo es el de compra, y crea la fila en purchases', async () => {
    for (const extraCosts of [undefined, []]) {
      const { first, buy, detail, cost } = await setup();
      const movement = await buy([{ variantId: first.id, quantity: 2, unitCost: 70 }], extraCosts);
      assert.equal(await cost(), '70.00');
      assert.deepEqual((await purchaseRow(movement.id)).map((row) => row.goods_total), ['140.00']);
      const body = await detail(movement.id);
      assert.deepEqual(
        [body.extraCosts, body.extraTotal, body.extraPerUnit, body.totalCost, body.purchaseTotal],
        [[], '0.00', '0.00', '140.00', '140.00'],
      );
      assert.equal(body.lines[0].finalCost, '70.00');
    }
  });

  it('adicionales inválidos: 400 y no cambia nada', async () => {
    const ctx = await setup();
    const items = [{ variantId: ctx.first.id, quantity: 1, unitCost: 60 }];
    const invalid = [
      shipping(0),
      shipping(-1),
      shipping('10.5'),
      shipping('abc'),
      [{ concept: '', amount: 10 }],
      [{ concept: '   ', amount: 10 }],
      [{ concept: 'x'.repeat(101), amount: 10 }],
      Array.from({ length: 21 }, () => ({ concept: 'Envío', amount: 10 })),
    ];
    const untouched = await snapshot(ctx);
    for (const extraCosts of invalid) {
      const res = await ctx.post(items, extraCosts);
      assert.equal(res.status, 400, JSON.stringify(extraCosts));
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    }
    assert.deepEqual(await snapshot(ctx), untouched);
  });

  it('total demasiado grande: 400 AMOUNT_TOO_LARGE y no cambia nada', async () => {
    const ctx = await setup();
    const untouched = await snapshot(ctx);
    for (const [quantity, extraCosts] of [
      [2, undefined],
      [1, shipping(100)],
    ]) {
      const res = await ctx.post([{ variantId: ctx.first.id, quantity, unitCost: 9_999_999_999 }], extraCosts);
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.equal(res.body.error.code, 'AMOUNT_TOO_LARGE');
    }
    assert.deepEqual(await snapshot(ctx), untouched);
  });

  it('una compra vieja, sin fila en purchases ni extraPerUnit, se ve, se anula y se recupera', async () => {
    const { business, first, detail, cost } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 2, unitCost: 70 }]);
    await pool.query('DELETE FROM purchases WHERE movement_id = ?', [movement.id]);
    await pool.query("UPDATE movements SET details = JSON_REMOVE(details, '$.extraPerUnit') WHERE id = ?", [movement.id]);

    const body = await detail(movement.id);
    assert.deepEqual(
      [body.extraCosts, body.extraTotal, body.extraPerUnit, body.totalCost, body.purchaseTotal],
      [[], '0.00', '0.00', '140.00', '140.00'],
    );
    assert.equal(body.lines[0].finalCost, '70.00');
    ok(await voidMovement(business.admin, movement.id));
    assert.equal(await cost(), '50.00');
    ok(await restoreMovement(business.admin, movement.id));
    assert.equal(await cost(), '70.00');
  });

  it('el vendedor no recibe ningún dato de la compra en el detalle, el buscador ni por código', async () => {
    const { business, first, buy, search, byCode } = await setup();
    const movement = await buy(
      [{ variantId: first.id, quantity: 2, unitCost: 8137 }],
      [
        { concept: 'Flete reservado', amount: 3313 },
        { concept: 'Caja reservada', amount: 4421 },
      ],
    );
    // Claves nuevas, conceptos y montos que solo existen como costo en este test.
    const leak =
      /"(purchaseCost|finalCost|finalSubtotal|extraCosts|extraTotal|extraPerUnit|purchaseTotal)":|reservad|"(8137|3313|4421|7734|3850|11987|16274|23974|24008)\.00"/;
    const responses = async (user) => [
      ok(await request(user, 'GET', `/movements/${movement.id}`)),
      await search(user),
      await byCode(user),
    ];

    for (const body of await responses(business.seller)) assert.doesNotMatch(JSON.stringify(body), leak);
    // Control: al admin sí le llegan, así que el regex de arriba busca datos que existen.
    const [detailBody, searchBody, codeBody] = await responses(business.admin);
    for (const key of ['finalCost', 'finalSubtotal', 'extraCosts', 'extraTotal', 'extraPerUnit', 'purchaseTotal']) {
      assert.ok(JSON.stringify(detailBody).includes(`"${key}":`), key);
    }
    assert.equal(searchBody.find((v) => v.variantId === first.id).purchaseCost, '8137.00');
    assert.equal(codeBody.variant.purchaseCost, '8137.00');
  });

  it('otro negocio no ve los adicionales ni el costo de compra', async () => {
    const mine = await setup();
    const other = await setup();
    const movement = await mine.one(8000, shipping(500));
    const repository = await import('../src/repositories/purchases-repository.js');

    assert.equal((await request(other.business.admin, 'GET', `/movements/${movement.id}`)).status, 404);
    assert.equal((await request(other.business.admin, 'GET', `/variants/by-code/${mine.first.code}`)).status, 404);
    assert.deepEqual(await repository.findExtraCosts(movement.id, other.business.id), []);
    assert.equal((await repository.findLastPurchaseCosts([mine.first.id], other.business.id)).size, 0);
    assert.deepEqual(await other.purchaseCosts(), ['50.00', '50.00']);
  });

  it('el historial encuentra la compra por C-xxxx y también por I-xxxx', async () => {
    const { business, one } = await setup();
    const movement = await one(60);
    const number = String(movement.id).padStart(4, '0');
    for (const q of [`C-${number}`, `c${movement.id}`, `I-${number}`]) {
      const res = ok(await request(business.admin, 'GET', `/movements?q=${q}`));
      assert.deepEqual(res.items.map((m) => [m.id, m.ref]), [[movement.id, `C-${number}`]], q);
    }
  });
});
