import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, createBusiness, createProduct, createSale, getSale, request, saleBody, stockMovement } from './helpers.js';

const { isWholePesos } = await import('../src/utils/money.js');
const { creditPerUnit } = await import('../src/services/returns-service.js');

function assertMoneyError(res, path) {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  const issue = res.body.error.details.find((d) => d.path === path);
  assert.ok(issue, `sin error en ${path}: ${JSON.stringify(res.body.error.details)}`);
  assert.match(issue.message, /pesos/);
}

describe('pesos enteros: unidad', () => {
  it('acepta 100, "100", "100.00" y "100.0"; rechaza centavos, negativos y basura', () => {
    for (const ok of [0, 100, '100', '100.00', '100.0', ' 100 ', '0']) assert.equal(isWholePesos(ok), true, String(ok));
    for (const bad of ['100.50', '100.01', 5.5, 100.5, '5.5', -1, '-1', '', 'abc', '1e3', null, undefined, NaN, 1e21]) {
      assert.equal(isWholePesos(bad), false, String(bad));
    }
  });

  it('el crédito por unidad se redondea hacia abajo AL PESO, en BigInt', () => {
    // $299 en 3 unidades: 99,67 → $99. Sin el redondeo al peso daría 9966 centavos.
    assert.equal(creditPerUnit({ lineTotalCents: 29900, quantity: 3, subtotalCents: 29900, totalCents: 29900 }), 9900);
    // Con descuento global: 100 × 2 de un total de 150 sobre 200 → 75 por unidad.
    assert.equal(creditPerUnit({ lineTotalCents: 20000, quantity: 2, subtotalCents: 20000, totalCents: 15000 }), 7500);
    // 100 pesos entre 3 unidades: 33,33 → $33.
    assert.equal(creditPerUnit({ lineTotalCents: 10000, quantity: 3, subtotalCents: 10000, totalCents: 10000 }), 3300);
    // Resultado siempre múltiplo de 100 y sin pérdida con productos mayores a 2^53.
    const big = creditPerUnit({
      lineTotalCents: 999_999_999_999,
      quantity: 7,
      subtotalCents: 999_999_999_999,
      totalCents: 999_999_999_999,
    });
    assert.equal(big % 100, 0);
    assert.equal(big, Number((999_999_999_999n / 700n) * 100n));
    assert.equal(creditPerUnit({ lineTotalCents: 0, quantity: 1, subtotalCents: 0, totalCents: 0 }), 0);
  });
});

describe('pesos enteros: API', () => {
  before(startServer);
  after(stopServer);

  it('precio de variante: acepta 100, "100" y "100.00"; rechaza centavos en alta y edición', async () => {
    const business = await createBusiness();
    const variants = (price) => [{ valueIds: [business.valueIds[0]], price, initialStock: 0 }];
    for (const price of [100, '100', '100.00']) {
      const res = await request(business.admin, 'POST', '/products', { name: 'Remera', categoryId: business.categoryIds[0], variants: variants(price) });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.variants[0].price, '100.00');
    }
    for (const price of ['100.50', 99.99]) {
      const res = await request(business.admin, 'POST', '/products', { name: 'Remera', categoryId: business.categoryIds[0], variants: variants(price) });
      assertMoneyError(res, 'variants.0.price');
    }

    const product = await createProduct(business);
    const edit = await request(business.admin, 'PATCH', `/products/${product.id}`, {
      reason: 'Cambio de precio',
      variants: { update: [{ id: product.variants[0].id, price: '120.50' }] },
    });
    assertMoneyError(edit, 'variants.update.0.price');
  });

  it('descuentos de línea y general, y cobros: centavos rechazados, no se guarda nada', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const item = { variantId: product.variants[0].id, quantity: 1 };

    const cases = [
      [[{ ...item, discount: '5.5' }], {}, 'items.0.discount'],
      [[item], { discount: '5.5' }, 'discount'],
      [[item], { payments: [{ method: 'cash', amount: '10.01' }] }, 'payments.0.amount'],
    ];
    for (const [items, extra, path] of cases) {
      assertMoneyError(await request(business.admin, 'POST', '/sales', saleBody(items, extra)), path);
    }

    const sale = await createSale(business, [{ ...item, discount: 10 }], { discount: '5', payments: [{ method: 'cash', amount: 50 }] });
    assert.equal(sale.total, '85.00');

    const pay = await request(business.admin, 'POST', `/sales/${sale.id}/payments`, { method: 'cash', amount: '10.50' });
    assertMoneyError(pay, 'amount');
    const ok = await request(business.admin, 'POST', `/sales/${sale.id}/payments`, { method: 'cash', amount: '35' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal((await getSale(business, sale.id)).paymentStatus, 'paid');
  });

  it('unitCost del ingreso y pagos del cambio: solo pesos enteros', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const variantId = product.variants[0].id;

    const bad = await request(business.admin, 'POST', '/movements/stock-in', { items: [{ variantId, quantity: 1, unitCost: '50.5' }] });
    assertMoneyError(bad, 'items.0.unitCost');
    const good = await stockMovement(business, 'stock-in', [{ variantId, quantity: 1, unitCost: 50 }]);
    assert.equal(good.items[0].unitPrice, '50.00');

    const sale = await createSale(business, [{ variantId, quantity: 1 }], { payments: [{ method: 'cash', amount: 100 }] });
    const exchange = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'Cambio de talle',
      resolution: 'exchange',
      items: [{ variantId, quantity: 1, damaged: false }],
      exchange: { items: [{ variantId: product.variants[1].id, quantity: 1 }], payments: [{ method: 'cash', amount: '1.5' }] },
    });
    assertMoneyError(exchange, 'exchange.payments.0.amount');
  });
});
