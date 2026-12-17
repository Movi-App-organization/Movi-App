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
  CUSTOMER,
} from './helpers.js';

// Venta de $333.00 ya cobrada y entregada:
//   A = first ×3 a $100 con descuento de línea $30  -> línea $270
//   B = second ×1 a $100                            -> línea $100
//   subtotal $370, descuento global $37, total $333 (factor 0,9)
//   crédito por unidad: A = $81.00, B = $90.00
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
  assert.equal(sale.total, '333.00');
  assert.equal(sale.paymentStatus, 'paid');
  return { business, product, first, second, sale };
}

const returnBody = (items, extra = {}) => ({
  reason: 'Talle equivocado',
  items,
  resolution: 'refund',
  refundMethod: 'cash',
  ...extra,
});

const doReturn = (user, saleId, body) => request(user, 'POST', `/sales/${saleId}/returns`, body);

async function stocks(business, product) {
  return (await getProduct(business, product.id)).variants.map((v) => v.stock);
}

async function countRows(business, type) {
  const [rows] = await pool.query('SELECT COUNT(*) AS n FROM movements WHERE business_id = ? AND type = ?', [
    business.id,
    type,
  ]);
  return rows[0].n;
}

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
}

describe('devoluciones y cambios', () => {
  before(startServer);
  after(stopServer);

  it('reintegra 1 de 3 unidades: stock +1 y crédito con descuentos', async () => {
    const { business, product, first, sale } = await setup();

    const res = await doReturn(business.seller, sale.id, returnBody([{ variantId: first.id, quantity: 1, damaged: false }]));

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.number, /^D-\d{4,}$/);
    assert.equal(res.body.credit, '81.00');
    assert.equal(res.body.refundAmount, '81.00');
    assert.equal(res.body.refundMethod, 'cash');
    assert.equal(res.body.status, 'active');
    assert.equal(res.body.exchangeSale, null);
    assert.deepEqual(res.body.sale, { id: sale.id, number: sale.number });
    assert.equal(res.body.items[0].unitCredit, '81.00');
    assert.equal(res.body.items[0].damaged, false);
    assert.deepEqual(await stocks(business, product), [8, 9]);

    const detail = await request(business.admin, 'GET', `/returns/${res.body.id}`);
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.body, res.body);

    const saleAfter = await getSale(business, sale.id);
    assert.equal(saleAfter.items[0].returnedQuantity, 1);
    assert.equal(saleAfter.items[1].returnedQuantity, 0);
    assert.deepEqual(saleAfter.returns, [
      {
        id: res.body.id,
        number: res.body.number,
        createdAt: saleAfter.returns[0].createdAt,
        credit: '81.00',
        refundAmount: '81.00',
        exchangeSaleId: null,
        status: 'active',
      },
    ]);
  });

  it('un ítem dañado no vuelve al stock pero igual se reintegra', async () => {
    const { business, product, first, sale } = await setup();

    const res = await doReturn(business.admin, sale.id, returnBody([{ variantId: first.id, quantity: 1, damaged: true }]));

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.credit, '81.00');
    assert.equal(res.body.items[0].damaged, true);
    assert.deepEqual(await stocks(business, product), [7, 9]);
  });

  it('la misma variante, una dañada y una sana: stock +1 y crédito por 2', async () => {
    const { business, product, first, sale } = await setup();

    const res = await doReturn(
      business.admin,
      sale.id,
      returnBody([
        { variantId: first.id, quantity: 1, damaged: true },
        { variantId: first.id, quantity: 1, damaged: false },
      ]),
    );

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.credit, '162.00');
    assert.equal(res.body.items.length, 2);
    assert.deepEqual(await stocks(business, product), [8, 9]);
  });

  it('el par (variantId, damaged) repetido es 400', async () => {
    const { business, first, sale } = await setup();

    const res = await doReturn(
      business.admin,
      sale.id,
      returnBody([
        { variantId: first.id, quantity: 1, damaged: false },
        { variantId: first.id, quantity: 1, damaged: false },
      ]),
    );

    assertError(res, 400, 'VALIDATION_ERROR');
  });

  it('devolver más de lo vendido, sumando una devolución anterior, es 400', async () => {
    const { business, product, first, sale } = await setup();

    const ok = await doReturn(business.admin, sale.id, returnBody([{ variantId: first.id, quantity: 2, damaged: false }]));
    assert.equal(ok.status, 201, JSON.stringify(ok.body));

    const tooMuch = await doReturn(
      business.admin,
      sale.id,
      returnBody([{ variantId: first.id, quantity: 2, damaged: false }]),
    );
    assertError(tooMuch, 400, 'RETURN_EXCEEDS_SOLD');
    assert.deepEqual(tooMuch.body.error.details, [{ variantId: first.id, sold: 3, returned: 2, requested: 2 }]);

    // Dañadas + sanas de la misma variante se suman.
    const mixed = await doReturn(
      business.admin,
      sale.id,
      returnBody([
        { variantId: first.id, quantity: 1, damaged: true },
        { variantId: first.id, quantity: 1, damaged: false },
      ]),
    );
    assertError(mixed, 400, 'RETURN_EXCEEDS_SOLD');
    assert.deepEqual(await stocks(business, product), [9, 9]);
  });

  it('dos devoluciones parciales de la misma línea nunca superan lo pagado por ella', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    // Línea de $299 por 3 unidades: no se divide exacto (99,67). El crédito baja al peso: $99.
    const sale = await createSale(business, [{ variantId: first.id, quantity: 3, discount: '1' }], {
      payments: [{ method: 'cash', amount: '299' }],
    });

    let credited = 0;
    for (let i = 0; i < 3; i += 1) {
      const res = await doReturn(business.admin, sale.id, returnBody([{ variantId: first.id, quantity: 1, damaged: false }]));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      // Falla si el redondeo al peso no se aplica (hacia abajo al centavo daría '99.66').
      assert.equal(res.body.credit, '99.00');
      assert.equal(res.body.items[0].unitCredit, '99.00');
      credited += Number(res.body.credit) * 100;
    }
    assert.ok(credited <= 29900, `crédito total ${credited} supera lo pagado`);

    const extra = await doReturn(business.admin, sale.id, returnBody([{ variantId: first.id, quantity: 1, damaged: false }]));
    assertError(extra, 400, 'RETURN_EXCEEDS_SOLD');
  });

  it('una variante que no estaba en la venta es 400', async () => {
    const { business, product, sale } = await setup();
    const other = await createProduct(business);

    const res = await doReturn(
      business.admin,
      sale.id,
      returnBody([{ variantId: other.variants[0].id, quantity: 1, damaged: false }]),
    );

    assertError(res, 400, 'RETURN_ITEM_NOT_IN_SALE');
    assert.deepEqual(await stocks(business, product), [7, 9]);
  });

  it('una venta con cobro pendiente o sin entregar es 409 SALE_NOT_SETTLED', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    const item = [{ variantId: first.id, quantity: 1 }];
    const unpaid = await createSale(business, item);
    const undelivered = await createSale(business, item, { delivered: false, payments: [{ method: 'cash', amount: '100.00' }] });
    const body = returnBody([{ variantId: first.id, quantity: 1, damaged: false }]);

    assertError(await doReturn(business.admin, unpaid.id, body), 409, 'SALE_NOT_SETTLED');
    assertError(await doReturn(business.admin, undelivered.id, body), 409, 'SALE_NOT_SETTLED');
    assert.equal(await countRows(business, 'return'), 0);
  });

  it('una venta anulada es 409 SALE_VOIDED', async () => {
    const { business, first, sale } = await setup();
    const voided = await voidMovement(business.admin, sale.id);
    assert.equal(voided.status, 200, JSON.stringify(voided.body));

    const res = await doReturn(business.admin, sale.id, returnBody([{ variantId: first.id, quantity: 1, damaged: false }]));

    assertError(res, 409, 'SALE_VOIDED');
  });

  it('una venta de otro negocio es 404', async () => {
    const { first, sale } = await setup();
    const other = await createBusiness();

    const res = await doReturn(other.admin, sale.id, returnBody([{ variantId: first.id, quantity: 1, damaged: false }]));
    const detail = await request(other.admin, 'GET', `/returns/${sale.id}`);

    assertError(res, 404, 'NOT_FOUND');
    assert.equal(detail.status, 404);
  });

  it('un reintegro sin refundMethod es 400 y no aplica nada', async () => {
    const { business, product, first, sale } = await setup();

    const res = await doReturn(business.admin, sale.id, {
      reason: 'Talle equivocado',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'refund',
    });

    assertError(res, 400, 'REFUND_METHOD_REQUIRED');
    assert.deepEqual(await stocks(business, product), [7, 9]);
    assert.equal(await countRows(business, 'return'), 0);
  });

  it('una venta con total 0 da crédito 0 y refundMethod null', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1, discount: '100.00' }]);
    assert.equal(sale.total, '0.00');

    const res = await doReturn(business.admin, sale.id, {
      reason: 'Prueba sin cargo',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'refund',
    });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.credit, '0.00');
    assert.equal(res.body.refundAmount, '0.00');
    assert.equal(res.body.refundMethod, null);
    assert.equal(res.body.items[0].unitCredit, '0.00');
  });

  it('cambio por un producto más caro: descuento = crédito y paga la diferencia', async () => {
    const { business, product, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [second.id]);

    const res = await doReturn(business.seller, sale.id, {
      reason: 'Prefiere otro modelo',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }], payments: [{ method: 'debit', amount: '169.00' }] },
    });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.credit, '81.00');
    assert.equal(res.body.refundAmount, '0.00');
    assert.equal(res.body.refundMethod, null);
    assert.equal(res.body.exchangeSale.total, '169.00');
    // first: 10 - 3 + 1 = 8. second: 10 - 1 (venta) - 1 (cambio) = 8.
    assert.deepEqual(await stocks(business, product), [8, 8]);

    const exchange = await getSale(business, res.body.exchangeSale.id);
    assert.equal(exchange.discount, '81.00');
    assert.equal(exchange.subtotal, '250.00');
    assert.equal(exchange.paymentStatus, 'paid');
    assert.equal(exchange.delivery.status, 'delivered');
    assert.equal(exchange.customerName, CUSTOMER.customerName);
    assert.equal(exchange.customerPhone, CUSTOMER.customerPhone);
    assert.equal(exchange.notes, `Cambio — devolución ${res.body.number} de la venta ${sale.number}`);

    const original = await getSale(business, sale.id);
    assert.equal(original.returns[0].exchangeSaleId, exchange.id);
  });

  it('cambio con diferencia sin cobrar deja la venta del reemplazo pendiente', async () => {
    const { business, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 250 WHERE id = ?', [second.id]);

    const res = await doReturn(business.admin, sale.id, {
      reason: 'Cambio a cuenta',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }] },
    });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    const exchange = await getSale(business, res.body.exchangeSale.id);
    assert.equal(exchange.paymentStatus, 'pending');
    assert.equal(exchange.balance, '169.00');
  });

  it('cambio por uno más barato: total 0 y reintegra la diferencia', async () => {
    const { business, product, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET price = 30 WHERE id = ?', [second.id]);
    const body = {
      reason: 'Prefiere otro modelo',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }] },
    };

    const missing = await doReturn(business.admin, sale.id, body);
    assertError(missing, 400, 'REFUND_METHOD_REQUIRED');
    assert.deepEqual(await stocks(business, product), [7, 9]);
    assert.equal(await countRows(business, 'return'), 0);

    const res = await doReturn(business.admin, sale.id, { ...body, refundMethod: 'transfer' });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.credit, '81.00');
    assert.equal(res.body.refundAmount, '51.00');
    assert.equal(res.body.refundMethod, 'transfer');
    assert.equal(res.body.exchangeSale.total, '0.00');
    const exchange = await getSale(business, res.body.exchangeSale.id);
    assert.equal(exchange.discount, '30.00');
    assert.equal(exchange.paymentStatus, 'paid');
    assert.deepEqual(await stocks(business, product), [8, 8]);
  });

  it('un cambio sin stock del reemplazo es 409 y no aplica nada', async () => {
    const { business, product, first, second, sale } = await setup();
    await pool.query('UPDATE variants SET stock = 0 WHERE id = ?', [second.id]);
    const salesBefore = await countRows(business, 'sale');

    const res = await doReturn(business.admin, sale.id, {
      reason: 'Prefiere otro modelo',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }] },
    });

    assertError(res, 409, 'INSUFFICIENT_STOCK');
    assert.deepEqual(await stocks(business, product), [7, 0]);
    assert.equal(await countRows(business, 'return'), 0);
    assert.equal(await countRows(business, 'sale'), salesBefore);
  });

  it('valida la forma del cambio', async () => {
    const { business, first, second, sale } = await setup();
    const items = [{ variantId: first.id, quantity: 1, damaged: false }];

    const noExchange = await doReturn(business.admin, sale.id, { reason: 'Cambio', items, resolution: 'exchange' });
    const refundWithExchange = await doReturn(
      business.admin,
      sale.id,
      returnBody(items, { exchange: { items: [{ variantId: second.id, quantity: 1 }] } }),
    );
    const shortReason = await doReturn(business.admin, sale.id, returnBody(items, { reason: 'x' }));

    assertError(noExchange, 400, 'VALIDATION_ERROR');
    assertError(refundWithExchange, 400, 'VALIDATION_ERROR');
    assertError(shortReason, 400, 'VALIDATION_ERROR');
  });

  it('anular una venta con devolución activa es 409 SALE_HAS_RETURNS', async () => {
    const { business, first, sale } = await setup();
    const ret = await doReturn(business.admin, sale.id, returnBody([{ variantId: first.id, quantity: 1, damaged: false }]));
    assert.equal(ret.status, 201);

    assertError(await voidMovement(business.admin, sale.id), 409, 'SALE_HAS_RETURNS');
  });

  it('anular la venta de un cambio es 409 EXCHANGE_SALE; la devolución se anula aparte', async () => {
    const { business, first, second, sale } = await setup();
    const ret = await doReturn(business.admin, sale.id, {
      reason: 'Prefiere otro modelo',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      refundMethod: 'cash',
      exchange: { items: [{ variantId: second.id, quantity: 1 }] },
    });
    assert.equal(ret.status, 201, JSON.stringify(ret.body));

    assertError(await voidMovement(business.admin, ret.body.exchangeSale.id), 409, 'EXCHANGE_SALE');
    assert.equal((await voidMovement(business.admin, ret.body.id)).status, 200);
  });

  it('dos devoluciones simultáneas de la misma línea no superan lo vendido', async () => {
    const { business, product, first, sale } = await setup();
    const body = returnBody([{ variantId: first.id, quantity: 2, damaged: false }]);

    const results = await Promise.all([
      doReturn(business.admin, sale.id, body),
      doReturn(business.seller, sale.id, body),
    ]);

    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 400], JSON.stringify(results.map((r) => r.body)));
    assert.deepEqual(await stocks(business, product), [9, 9]);
  });
});
