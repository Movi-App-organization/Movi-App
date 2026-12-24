import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  createSale,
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

const fails = (res, status, code) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  return res.body.error;
};

const cash = (amount) => ({ method: 'cash', amount });

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first] = product.variants;
  const admin = (method, path, body) => request(business.admin, method, path, body);

  const post = ({ unitCost = 10000, quantity = 3, ...extra } = {}) =>
    admin('POST', '/movements/stock-in', { items: [{ variantId: first.id, quantity, unitCost }], ...extra });
  const buy = async (body) => ok(await post(body), 201);
  const detail = async (id) => ok(await admin('GET', `/movements/${id}`));
  const purchase = async (id) => (await detail(id)).purchase;
  const pay = (id, body) => admin('POST', `/purchases/${id}/payments`, body);
  const voidPay = (id, paymentId, body = { reason: 'Cargado por error' }) =>
    admin('POST', `/purchases/${id}/payments/${paymentId}/void`, body);
  const history = async (query = '') => ok(await admin('GET', `/movements?limit=100${query}`)).items;
  const unpaid = async () => (await history('&type=purchase_unpaid')).map((row) => row.id);

  return { business, product, first, post, buy, detail, purchase, pay, voidPay, history, unpaid };
}

// Mercadería 30000, envío 10000 y embalaje 12000, con los dos primeros pagos.
const sample = () => ({
  supplierName: 'Textil Sur',
  payment: { method: 'transfer', amount: 20000 },
  extraCosts: [
    { concept: 'Envío', amount: 10000, payment: cash(10000) },
    { concept: 'Embalaje', amount: 12000 },
  ],
});

const state = (block) => [block.paidAmount, block.balance, block.paymentStatus];

// Todo lo que una compra rechazada no puede tocar.
async function snapshot({ business, product }) {
  const count = async (table) => {
    const [rows] = await pool.query(`SELECT COUNT(*) AS n FROM ${table} WHERE business_id = ?`, [business.id]);
    return Number(rows[0].n);
  };
  return {
    variants: (await getProduct(business, product.id)).variants.map(({ stock, cost, price }) => ({ stock, cost, price })),
    movements: await count('movements'),
    purchases: await count('purchases'),
    extras: await count('purchase_extra_costs'),
    payments: await count('purchase_payments'),
  };
}

const paymentRows = async (purchaseId) => {
  const [rows] = await pool.query(
    'SELECT id, status, amount, void_reason FROM purchase_payments WHERE purchase_id = ? ORDER BY id',
    [purchaseId],
  );
  return rows;
};

describe('proveedor y pagos de la compra', () => {
  it('1. total, pagado, deuda y estado de cada concepto, con los montos reales', async () => {
    const { buy, purchase } = await setup();
    const movement = await buy(sample());
    const block = await purchase(movement.id);

    assert.deepEqual(
      [block.id, block.ref, block.supplierName, block.total],
      [movement.id, movement.ref, 'Textil Sur', '52000.00'],
    );
    assert.deepEqual(state(block), ['30000.00', '22000.00', 'partial']);
    assert.deepEqual(
      block.concepts.map((c) => [c.concept, c.amount, ...state(c), c.payments.map((p) => [p.method, p.amount])]),
      [
        [null, '30000.00', '20000.00', '10000.00', 'partial', [['transfer', '20000.00']]],
        ['Envío', '10000.00', '10000.00', '0.00', 'paid', [['cash', '10000.00']]],
        ['Embalaje', '12000.00', '0.00', '12000.00', 'pending', []],
      ],
    );
    assert.equal(block.concepts[0].extraCostId, null);
  });

  it('2. sin proveedor ni pagos todo queda pending; una mercadería de 0 queda paid y no es deuda', async () => {
    const { buy, purchase, unpaid } = await setup();
    const plain = await buy({ extraCosts: [{ concept: 'Envío', amount: 100 }] });
    const block = await purchase(plain.id);
    assert.equal(block.supplierName, null);
    assert.deepEqual(block.concepts.map((c) => c.paymentStatus), ['pending', 'pending']);

    const free = await buy({ unitCost: 0 });
    const freeBlock = await purchase(free.id);
    assert.deepEqual([freeBlock.total, ...state(freeBlock)], ['0.00', '0.00', '0.00', 'paid']);
    assert.equal(freeBlock.concepts[0].paymentStatus, 'paid');
    const [[row]] = await pool.query('SELECT payment_status FROM purchases WHERE movement_id = ?', [free.id]);
    assert.equal(row.payment_status, 'paid');
    assert.deepEqual(await unpaid(), [plain.id]);
  });

  it('3. un pago inicial que supera la mercadería o un adicional: 400 y no se guarda nada', async () => {
    const ctx = await setup();
    const untouched = await snapshot(ctx);
    for (const body of [
      { payment: cash(30001) },
      { payment: cash(100), extraCosts: [{ concept: 'Envío', amount: 100, payment: cash(101) }] },
      { unitCost: 0, payment: cash(1) },
    ]) {
      fails(await ctx.post(body), 400, 'INVALID_PAYMENT_AMOUNT');
    }
    assert.deepEqual(await snapshot(ctx), untouched);
  });

  it('4. proveedor, medio o monto inválidos: 400 y no cambia nada', async () => {
    const ctx = await setup();
    const untouched = await snapshot(ctx);
    const badPayments = [{ method: 'bitcoin', amount: 10 }, cash(0), cash('10.5')];
    for (const body of [
      { supplierName: '' },
      { supplierName: '   ' },
      { supplierName: 'x'.repeat(101) },
      ...badPayments.map((payment) => ({ payment })),
      ...badPayments.map((payment) => ({ extraCosts: [{ concept: 'Envío', amount: 100, payment }] })),
    ]) {
      fails(await ctx.post(body), 400, 'VALIDATION_ERROR');
    }
    assert.deepEqual(await snapshot(ctx), untouched);
  });

  it('5. pagos posteriores hasta completar cada concepto; no se puede pagar de más', async () => {
    const { buy, purchase, pay } = await setup();
    const movement = await buy(sample());
    const [, , packaging] = (await purchase(movement.id)).concepts;

    const over = fails(await pay(movement.id, cash(10001)), 400, 'INVALID_PAYMENT_AMOUNT');
    assert.deepEqual(over.details, { balance: '10000.00' });
    fails(await pay(movement.id, cash(0)), 400, 'INVALID_PAYMENT_AMOUNT');

    const partial = ok(await pay(movement.id, { method: 'debit', amount: 4000, extraCostId: packaging.extraCostId }), 201);
    assert.deepEqual(state(partial.concepts[2]), ['4000.00', '8000.00', 'partial']);
    ok(await pay(movement.id, { method: 'credit', amount: 8000, extraCostId: packaging.extraCostId }), 201);
    const done = ok(await pay(movement.id, { ...cash(10000), extraCostId: null }), 201);
    assert.deepEqual(state(done), ['52000.00', '0.00', 'paid']);
    assert.deepEqual(done, await purchase(movement.id));

    fails(await pay(movement.id, cash(1)), 409, 'PURCHASE_ALREADY_PAID');
    fails(await pay(movement.id, { ...cash(1), extraCostId: packaging.extraCostId }), 409, 'PURCHASE_ALREADY_PAID');
  });

  it('6. un extraCostId de otra compra o de otro negocio responde 404', async () => {
    const mine = await setup();
    const other = await setup();
    const movement = await mine.buy(sample());
    for (const foreign of [await mine.buy(sample()), await other.buy(sample())]) {
      const [rows] = await pool.query('SELECT id FROM purchase_extra_costs WHERE purchase_id = ?', [foreign.id]);
      fails(await mine.pay(movement.id, { ...cash(1), extraCostId: rows[1].id }), 404, 'NOT_FOUND');
    }
    assert.equal((await paymentRows(movement.id)).length, 2);
  });

  it('7. dos pagos simultáneos por todo el saldo: entra uno solo', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { buy, purchase, pay } = await setup();
      const movement = await buy();
      const results = await Promise.all([pay(movement.id, cash(30000)), pay(movement.id, cash(30000))]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results.map((r) => r.body)));
      assert.deepEqual(state(await purchase(movement.id)), ['30000.00', '0.00', 'paid']);
      assert.equal((await paymentRows(movement.id)).length, 1);
    }
  });

  it('8. anular un pago devuelve la deuda; con motivo, una sola vez y sobre su compra', async () => {
    const { buy, purchase, voidPay } = await setup();
    const movement = await buy(sample());
    const second = await buy();
    const [goods] = (await purchase(movement.id)).concepts;
    const { id: paymentId } = goods.payments[0];

    fails(await voidPay(movement.id, paymentId, {}), 400, 'VALIDATION_ERROR');
    fails(await voidPay(second.id, paymentId), 404, 'NOT_FOUND');

    const block = ok(await voidPay(movement.id, paymentId));
    assert.deepEqual(state(block), ['10000.00', '42000.00', 'partial']);
    assert.deepEqual(state(block.concepts[0]), ['0.00', '30000.00', 'pending']);
    assert.equal(block.concepts[0].payments[0].status, 'voided');
    fails(await voidPay(movement.id, paymentId), 409, 'PAYMENT_ALREADY_VOIDED');
  });

  it('9. anular la compra anula sus pagos activos y recuperarla reactiva solo esos', async () => {
    const { business, buy, detail, purchase, pay, voidPay } = await setup();
    const movement = await buy(sample());
    const [goods, shipping] = (await purchase(movement.id)).concepts;
    const [dropped, kept] = [goods.payments[0].id, shipping.payments[0].id];
    ok(await voidPay(movement.id, dropped));

    ok(await voidMovement(business.admin, movement.id));
    const voided = await detail(movement.id);
    assert.deepEqual(voided.details.voidedPurchasePaymentIds, [kept]);
    assert.deepEqual((await paymentRows(movement.id)).map((p) => [p.status, p.void_reason]), [
      ['voided', 'Cargado por error'],
      ['voided', `Anulación de la compra ${movement.ref}`],
    ]);
    // Al anular, lo pagado queda como estaba.
    assert.equal(voided.purchase.paidAmount, '10000.00');
    fails(await pay(movement.id, cash(1)), 409, 'PURCHASE_VOIDED');
    fails(await voidPay(movement.id, kept), 409, 'PURCHASE_VOIDED');

    ok(await restoreMovement(business.admin, movement.id));
    assert.deepEqual((await paymentRows(movement.id)).map((p) => p.status), ['voided', 'active']);
    assert.deepEqual(state(await purchase(movement.id)), ['10000.00', '42000.00', 'partial']);
  });

  it('10. una compra sin fila en purchases: purchase null, sin deuda, y se anula y recupera', async () => {
    const { business, buy, detail, pay, history, unpaid } = await setup();
    const movement = await buy();
    await pool.query('DELETE FROM purchases WHERE movement_id = ?', [movement.id]);

    assert.equal((await detail(movement.id)).purchase, null);
    assert.equal((await history()).find((row) => row.id === movement.id).purchase, null);
    assert.deepEqual(await unpaid(), []);
    fails(await pay(movement.id, cash(1)), 409, 'PURCHASE_WITHOUT_PAYMENTS');
    ok(await voidMovement(business.admin, movement.id));
    ok(await restoreMovement(business.admin, movement.id));
    assert.equal((await detail(movement.id)).purchase, null);
  });

  it('11. el historial muestra la deuda y purchase_unpaid filtra las compras sin pagar', async () => {
    const { business, first, buy, history, unpaid } = await setup();
    const owesGoods = await buy(sample());
    const owesExtra = await buy({ payment: cash(30000), extraCosts: [{ concept: 'Envío', amount: 500 }] });
    const paid = await buy({ payment: cash(30000), extraCosts: [{ concept: 'Envío', amount: 500, payment: cash(500) }] });
    const voided = await buy();
    ok(await voidMovement(business.admin, voided.id));
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { payments: [] });

    const rows = await history('&status=all');
    const purchaseOf = (id) => rows.find((row) => row.id === id).purchase;
    assert.deepEqual(purchaseOf(owesGoods.id), {
      supplierName: 'Textil Sur',
      total: '52000.00',
      balance: '22000.00',
      paymentStatus: 'partial',
    });
    assert.deepEqual(purchaseOf(owesExtra.id), {
      supplierName: null,
      total: '30500.00',
      balance: '500.00',
      paymentStatus: 'partial',
    });
    assert.equal(purchaseOf(paid.id).paymentStatus, 'paid');
    assert.equal(purchaseOf(sale.id), null);
    assert.deepEqual(await unpaid(), [owesExtra.id, owesGoods.id]);
    assert.deepEqual((await history('&type=purchase_unpaid&status=all')).map((r) => r.id), [owesExtra.id, owesGoods.id]);
  });

  it('12. el vendedor no paga, no filtra y no recibe ningún dato de la compra', async () => {
    const { business, buy, detail, purchase, pay, voidPay } = await setup();
    // Proveedor y montos que solo existen como datos de la compra en este test.
    const movement = await buy({
      unitCost: 8123,
      quantity: 1,
      supplierName: 'Proveedor Reservado',
      payment: cash(4507),
      extraCosts: [{ concept: 'Flete', amount: 3319, payment: cash(1213) }],
    });
    ok(await voidMovement(business.admin, movement.id));
    ok(await restoreMovement(business.admin, movement.id));
    const { concepts } = await purchase(movement.id);

    const seller = (method, path, body) => request(business.seller, method, path, body);
    fails(await seller('POST', `/purchases/${movement.id}/payments`, cash(1)), 403, 'FORBIDDEN');
    fails(
      await seller('POST', `/purchases/${movement.id}/payments/${concepts[0].payments[0].id}/void`, { reason: 'Prueba' }),
      403,
      'FORBIDDEN',
    );
    fails(await seller('GET', '/movements?type=purchase_unpaid'), 403, 'FORBIDDEN');

    const paths = [`/movements/${movement.id}`, '/movements?status=all', '/dashboard'];
    const leak =
      /"(purchase|voidedPurchasePaymentIds)":|purchase_payment|Reservado|"(8123|3319|11442|4507|1213|5720|5722|3616|2106)\.00"/;
    for (const path of paths) assert.doesNotMatch(JSON.stringify(ok(await seller('GET', path))), leak, path);

    // Control: al admin sí le llegan, así que el regex de arriba busca datos que existen.
    const adminBodies = [];
    for (const path of paths) adminBodies.push(JSON.stringify(ok(await request(business.admin, 'GET', path))));
    for (const [index, body] of adminBodies.entries()) assert.match(body, /Proveedor Reservado/, paths[index]);
    for (const text of ['"purchase":', '"voidedPurchasePaymentIds":', 'purchase_payment', '"4507.00"', '"1213.00"']) {
      assert.ok(adminBodies[0].includes(text), text);
    }
    assert.equal((await detail(movement.id)).purchase.balance, '5722.00');
    assert.ok(adminBodies[1].includes('"5722.00"'));
    assert.equal((await pay(movement.id, cash(1))).status, 201);
    assert.equal((await voidPay(movement.id, concepts[0].payments[0].id)).status, 200);
  });

  it('13. otro negocio no puede ver, pagar ni anular', async () => {
    const mine = await setup();
    const other = await setup();
    const movement = await mine.buy(sample());
    const [goods] = (await mine.purchase(movement.id)).concepts;
    const theirs = (method, path, body) => request(other.business.admin, method, path, body);

    fails(await theirs('GET', `/movements/${movement.id}`), 404, 'NOT_FOUND');
    fails(await theirs('POST', `/purchases/${movement.id}/payments`, cash(1)), 404, 'NOT_FOUND');
    fails(
      await theirs('POST', `/purchases/${movement.id}/payments/${goods.payments[0].id}/void`, { reason: 'Prueba' }),
      404,
      'NOT_FOUND',
    );
    assert.deepEqual(await other.unpaid(), []);
    assert.deepEqual((await paymentRows(movement.id)).map((p) => p.status), ['active', 'active']);
  });

  it('14. un evento purchase_payment por pago, con su concepto, también los anulados', async () => {
    const { buy, detail, purchase, voidPay } = await setup();
    const movement = await buy(sample());
    const [goods] = (await purchase(movement.id)).concepts;
    ok(await voidPay(movement.id, goods.payments[0].id));

    const events = (await detail(movement.id)).events.filter((e) => e.kind === 'purchase_payment');
    assert.deepEqual(
      events.map(({ data }) => [data.concept, data.method, data.amount, data.status]),
      [
        [null, 'transfer', '20000.00', 'voided'],
        ['Envío', 'cash', '10000.00', 'active'],
      ],
    );
    assert.ok(events.every((e) => e.user.name === 'admin' && e.at && e.data.paymentId));
  });

  it('15. pagar mientras se anula la compra: sin deadlock y con los montos consistentes', async () => {
    for (let round = 0; round < 10; round += 1) {
      const { business, buy, purchase, pay } = await setup();
      const movement = await buy();
      const [paid, voided] = await Promise.all([
        pay(movement.id, cash(1000)),
        voidMovement(business.admin, movement.id),
      ]);
      ok(voided);
      const entered = paid.status === 201;
      if (!entered) fails(paid, 409, 'PURCHASE_VOIDED');
      assert.deepEqual((await paymentRows(movement.id)).map((p) => p.status), entered ? ['voided'] : [], `ronda ${round}`);

      ok(await restoreMovement(business.admin, movement.id));
      assert.equal((await purchase(movement.id)).paidAmount, entered ? '1000.00' : '0.00', `ronda ${round}`);
    }
  });
});
