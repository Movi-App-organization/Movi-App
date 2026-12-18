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
  getSale,
  request,
  voidMovement,
  restoreMovement,
} from './helpers.js';

// Venta original de $333 (subtotal 370: A = first ×3 con descuento de línea $30, B = second ×1; descuento
// general $37). Crédito por unidad de A = floor(270 × 333 / (3 × 370)) = $81 sobre $100 de lista (0,81);
// el de B es $90 sobre $100 (0,90). El reemplazo es `second`, al precio que cada caso fije.
// Con "aplicar descuento", el neto del reemplazo = piso(subtotal × crédito de lo devuelto / lista de lo devuelto).
async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const sale = await createSale(
    business,
    [
      { variantId: first.id, quantity: 3, discount: '30.00' },
      { variantId: second.id, quantity: 1 },
    ],
    { discount: '37.00', payments: [{ method: 'cash', amount: '333.00' }] },
  );
  return { business, product, first, second, sale };
}

const cash = (amount) => [{ method: 'cash', amount }];
const doReturn = (user, saleId, body) => request(user, 'POST', `/sales/${saleId}/returns`, body);
const stocks = async (business, product) => (await getProduct(business, product.id)).variants.map((v) => v.stock);

function exchangeBody(first, second, { qty = 1, keep, payments = [], damaged = false, extra, items } = {}) {
  return {
    reason: 'Prefiere otro modelo',
    items: items ?? [{ variantId: first.id, quantity: 1, damaged }],
    resolution: 'exchange',
    refundMethod: 'cash',
    exchange: {
      items: [{ variantId: second.id, quantity: qty }],
      payments,
      ...(keep === undefined ? {} : { applyOriginalDiscount: keep }),
      ...extra,
    },
  };
}

// Mismos casos y mismos pesos que `returnMath.test.ts` del front (computeReturn).
//   precio del reemplazo, conservar descuento → neto, a cobrar, a reintegrar
const CASES = [
  { price: 250, keep: false, net: 250, charged: 169, refunded: 0 },
  { price: 250, keep: true, net: 202, charged: 121, refunded: 0 },
  { price: 60, keep: false, net: 60, charged: 0, refunded: 21 },
  { price: 60, keep: true, net: 48, charged: 0, refunded: 33 },
  { price: 81, keep: false, net: 81, charged: 0, refunded: 0 },
  { price: 81, keep: true, net: 65, charged: 0, refunded: 16 },
  { price: 90, keep: true, net: 72, charged: 0, refunded: 9 },
  { price: 101, keep: true, net: 81, charged: 0, refunded: 0 },
];

describe('cambios: applyOriginalDiscount (Fase 5)', () => {
  before(startServer);
  after(stopServer);

  for (const c of CASES) {
    it(`reemplazo $${c.price} ${c.keep ? 'conservando' : 'sin conservar'} el descuento: neto ${c.net}, cobrar ${c.charged}, reintegrar ${c.refunded}`, async () => {
      const { business, product, first, second, sale } = await setup();
      await pool.query('UPDATE variants SET price = ? WHERE id = ?', [c.price, second.id]);

      const payments = c.charged > 0 ? [{ method: 'debit', amount: String(c.charged) }] : [];
      const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: c.keep, payments }));
      assert.equal(res.status, 201, JSON.stringify(res.body));

      assert.equal(res.body.credit, '81.00');
      assert.equal(res.body.replacementNet, `${c.net}.00`);
      assert.equal(res.body.charged, `${c.charged}.00`);
      assert.equal(res.body.refunded, `${c.refunded}.00`);
      assert.equal(res.body.refundAmount, `${c.refunded}.00`);
      assert.equal(res.body.refundMethod, c.refunded > 0 ? 'cash' : null);
      assert.equal(res.body.applyOriginalDiscount, c.keep);

      // La venta de reemplazo queda con total = a cobrar, y paga si se cobró.
      const exchange = await getSale(business, res.body.exchangeSale.id);
      assert.equal(exchange.total, `${c.charged}.00`);
      assert.equal(exchange.subtotal, `${c.price}.00`);
      assert.equal(exchange.discount, `${c.price - c.charged}.00`);
      assert.equal(exchange.paymentStatus, 'paid');
      assert.equal(res.body.exchangeSale.paidAmount, `${c.charged}.00`);

      // first: 10 − 3 + 1 = 8. second: 10 − 1 (venta) − 1 (cambio) = 8.
      assert.deepEqual(await stocks(business, product), [8, 8]);
    });
  }

  // Devuelve otra combinación de líneas: la proporción es la de lo devuelto, no la de toda la venta.
  const COMBOS = [
    { name: '1 B (solo descuento general, 0,90)', items: (f, s) => [{ variantId: s.id, quantity: 1, damaged: false }], credit: 90, net: 225, charged: 135 },
    { name: '2 A (crédito 162 sobre 200 de lista)', items: (f) => [{ variantId: f.id, quantity: 2, damaged: false }], credit: 162, net: 202, charged: 40 },
    { name: '1 A + 1 B (crédito 171 sobre 200 de lista)', items: (f, s) => [{ variantId: f.id, quantity: 1, damaged: false }, { variantId: s.id, quantity: 1, damaged: false }], credit: 171, net: 213, charged: 42 },
  ];
  for (const c of COMBOS) {
    it(`devuelve ${c.name}: reemplazo de $250 conservando el descuento → neto ${c.net}, cobrar ${c.charged}`, async () => {
      const { business, first, second, sale } = await setup();
      const other = await createProduct(business);
      const replacement = other.variants[0];
      await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [replacement.id]);
      const res = await doReturn(
        business.admin,
        sale.id,
        exchangeBody(first, replacement, { keep: true, items: c.items(first, second), payments: [{ method: 'cash', amount: String(c.charged) }] }),
      );
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual([res.body.credit, res.body.replacementNet, res.body.charged], [`${c.credit}.00`, `${c.net}.00`, `${c.charged}.00`]);
    });
  }

  it('hereda también el descuento de producto: una venta con solo descuento de línea (sin descuento general)', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    // 2 × $100 con $50 de descuento de línea: total $150, crédito por unidad $75 sobre $100 de lista.
    const sale = await createSale(business, [{ variantId: first.id, quantity: 2, discount: '50.00' }], { payments: cash('150.00') });
    await pool.query('UPDATE variants SET price = 200 WHERE id = ?', [second.id]);
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: true, payments: cash('50.00') }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    // neto = piso(200 × 75 / 100) = 150; a cobrar = 150 − 75 = 75.
    assert.deepEqual([res.body.credit, res.body.replacementNet, res.body.charged], ['75.00', '150.00', '75.00']);
  });

  it('ejemplo: devuelve $16.990 con $15.343 de crédito, reemplazo de $15.000 → neto $13.545, reintegra $1.798', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    await pool.query('UPDATE variants SET price = 16990 WHERE id = ?', [first.id]);
    await pool.query('UPDATE variants SET price = 15000 WHERE id = ?', [second.id]);
    // $16.990 con descuento general de $1.647: total $15.343.
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { discount: '1647.00', payments: cash('15343.00') });
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: true }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.credit, res.body.replacementNet, res.body.charged, res.body.refunded], ['15343.00', '13545.00', '0.00', '1798.00']);
  });

  it('sin applyOriginalDiscount se comporta como antes (equivale a false)', async () => {
    const { business, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [second.id]);
    const res = await doReturn(business.seller, sale.id, exchangeBody(first, second, { payments: [{ method: 'debit', amount: '169.00' }] }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.replacementNet, '250.00');
    assert.equal(res.body.charged, '169.00');
    assert.equal(res.body.applyOriginalDiscount, false);
  });

  it('una venta sin descuento general: conservar el descuento no cambia nada', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    const sale = await createSale(business, [{ variantId: first.id, quantity: 2 }], { payments: [{ method: 'cash', amount: '200.00' }] });
    await pool.query('UPDATE variants SET price = 150 WHERE id = ?', [second.id]);
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: true, payments: [{ method: 'cash', amount: '50.00' }] }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.credit, res.body.replacementNet, res.body.charged, res.body.refunded], ['100.00', '150.00', '50.00', '0.00']);
  });

  it('una línea que no divide exacto: 100 entre 3 unidades acredita $33 por unidad (floor por unidad)', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    // 3 × $100 = $300 con descuento general de $200: el cliente pagó $100.
    const sale = await createSale(business, [{ variantId: first.id, quantity: 3 }], { discount: '200.00', payments: [{ method: 'cash', amount: '100.00' }] });
    const res = await doReturn(business.admin, sale.id, {
      reason: 'No le gustó',
      items: [{ variantId: first.id, quantity: 3, damaged: false }],
      resolution: 'refund',
      refundMethod: 'cash',
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.items[0].unitCredit, '33.00');
    assert.equal(res.body.credit, '99.00');
    assert.equal(res.body.refunded, '99.00');
    assert.equal(res.body.replacementNet, '0.00');
    assert.equal(res.body.charged, '0.00');
    void second;
  });

  it('con una unidad dañada no vuelve al stock, pero el cálculo es el mismo', async () => {
    const { business, product, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [second.id]);
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: true, damaged: true, payments: [{ method: 'cash', amount: '121.00' }] }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.charged, '121.00');
    // first: 10 − 3 (sin reponer la dañada) = 7. second: 8.
    assert.deepEqual(await stocks(business, product), [7, 8]);
    assert.equal(res.body.items[0].damaged, true);
  });

  it('applyOriginalDiscount que no es booleano da 400 y no guarda nada', async () => {
    const { business, product, first, second, sale } = await setup();
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: 'si' }));
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(await stocks(business, product), [7, 9]);
  });

  it('reemplazo sin stock: 409 INSUFFICIENT_STOCK y no se guarda nada (ni la devolución)', async () => {
    const { business, product, first, second, sale } = await setup();
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { qty: 50, keep: true }));
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.error.code, 'INSUFFICIENT_STOCK');
    assert.equal(res.body.error.details[0].variantId, second.id);
    assert.deepEqual(await stocks(business, product), [7, 9]);
    assert.equal((await getSale(business, sale.id)).returns.length, 0);
  });

  it('roles y aislamiento: token inválido 401, venta de otro negocio 404, variante de otro negocio 422', async () => {
    const { business, first, second, sale } = await setup();
    const other = await setup();

    assert.equal((await doReturn({ token: 'x' }, sale.id, exchangeBody(first, second, { keep: true }))).status, 401);
    assert.equal((await doReturn(other.business.admin, sale.id, exchangeBody(other.first, other.second, { keep: true }))).status, 404);
    const crossed = await doReturn(business.admin, sale.id, exchangeBody(first, other.second, { keep: true }));
    assert.equal(crossed.status, 422, JSON.stringify(crossed.body));
    assert.equal((await getSale(business, sale.id)).returns.length, 0);
  });

  it('el detalle del movimiento trae líneas de reemplazo, neto y descuento de la venta original (lo heredado de lo devuelto)', async () => {
    const { business, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [second.id]);
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: true, payments: [{ method: 'cash', amount: '121.00' }] }));
    assert.equal(res.status, 201, JSON.stringify(res.body));

    const detail = await request(business.seller, 'GET', `/movements/${res.body.id}`);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    const ret = detail.body.return;
    assert.equal(ret.resolution, 'exchange');
    assert.equal(ret.replacementNet, '202.00');
    assert.equal(ret.originalDiscount, '48.00');
    assert.equal(ret.applyOriginalDiscount, true);
    assert.equal(ret.difference, '121.00');
    assert.equal(ret.replacementItems.length, 1);
    assert.deepEqual(
      { quantity: ret.replacementItems[0].quantity, unitPrice: ret.replacementItems[0].unitPrice, total: ret.replacementItems[0].total },
      { quantity: 1, unitPrice: '250.00', total: '250.00' },
    );
    assert.equal(ret.exchangeSale.paidAmount, '121.00');
  });

  it('una devolución anterior a estos campos cae a neto = reemplazo y descuento original 0', async () => {
    const { business, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [second.id]);
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { payments: [{ method: 'cash', amount: '169.00' }] }));
    await pool.query(
      `UPDATE movements SET details = JSON_REMOVE(details, '$.replacementNet', '$.charged', '$.applyOriginalDiscount')
       WHERE business_id = ? AND id = ?`,
      [business.id, res.body.id],
    );
    const ret = (await request(business.admin, 'GET', `/movements/${res.body.id}`)).body.return;
    assert.deepEqual([ret.replacementNet, ret.charged, ret.originalDiscount, ret.applyOriginalDiscount], ['250.00', '169.00', '0.00', false]);
  });

  it('anular y recuperar un cambio con descuento deja el stock como estaba', async () => {
    const { business, product, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [second.id]);
    const res = await doReturn(business.admin, sale.id, exchangeBody(first, second, { keep: true, payments: [{ method: 'cash', amount: '121.00' }] }));
    assert.deepEqual(await stocks(business, product), [8, 8]);

    const voided = await voidMovement(business.admin, res.body.id);
    assert.equal(voided.status, 200, JSON.stringify(voided.body));
    assert.deepEqual(await stocks(business, product), [7, 9]);

    const restored = await restoreMovement(business.admin, res.body.id);
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    assert.deepEqual(await stocks(business, product), [8, 8]);
  });

  it('units suma las unidades; itemsCount sigue contando líneas', async () => {
    const { business, sale } = await setup();
    const list = await request(business.seller, 'GET', '/sales?status=active&limit=10');
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const row = list.body.items.find((s) => s.id === sale.id);
    assert.equal(row.units, 4);
    assert.equal(row.itemsCount, 2);
    assert.equal(typeof row.units, 'number');
  });

  it('otro negocio no ve la venta', async () => {
    const { sale } = await setup();
    const other = await createBusiness();
    const list = await request(other.admin, 'GET', '/sales?status=active');
    assert.equal(list.body.items.some((s) => s.id === sale.id), false);
  });
});
