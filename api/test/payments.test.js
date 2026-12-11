import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  request,
  createSale,
  getSale,
  forceVoidSale,
} from './helpers.js';

// Venta de 300.00 sin cobros.
async function setup(extra) {
  const business = await createBusiness();
  const product = await createProduct(business);
  const sale = await createSale(business, [{ variantId: product.variants[0].id, quantity: 3 }], extra);
  return { business, sale };
}

const pay = (user, saleId, amount, method = 'cash') =>
  request(user, 'POST', `/sales/${saleId}/payments`, { method, amount });

const voidPayment = (user, paymentId, body = { reason: 'Cargado por error' }) =>
  request(user, 'POST', `/payments/${paymentId}/void`, body);

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
}

describe('cobros', () => {
  before(startServer);
  after(stopServer);

  it('un cobro parcial deja partial y el que completa deja paid', async () => {
    const { business, sale } = await setup();

    const partial = await pay(business.admin, sale.id, '100.00');
    assert.equal(partial.status, 201, JSON.stringify(partial.body));
    assert.equal(partial.body.paymentStatus, 'partial');
    assert.equal(partial.body.paidAmount, '100.00');
    assert.equal(partial.body.balance, '200.00');

    const full = await pay(business.admin, sale.id, '200', 'transfer');
    assert.equal(full.status, 201, JSON.stringify(full.body));
    assert.equal(full.body.paymentStatus, 'paid');
    assert.equal(full.body.balance, '0.00');
    assert.equal(full.body.payments.length, 2);
  });

  it('un cobro mayor al saldo, o de 0, responde 400 con el saldo', async () => {
    const { business, sale } = await setup({ payments: [{ method: 'cash', amount: '100.00' }] });

    for (const amount of ['200.01', '0']) {
      const res = await pay(business.admin, sale.id, amount);
      assertError(res, 400, 'INVALID_PAYMENT_AMOUNT');
      assert.deepEqual(res.body.error.details, { balance: '200.00' });
    }
    assert.equal((await getSale(business, sale.id)).payments.length, 1);
  });

  it('cobrar una venta pagada responde 409', async () => {
    const { business, sale } = await setup({ payments: [{ method: 'cash', amount: '300.00' }] });

    assertError(await pay(business.admin, sale.id, '1.00'), 409, 'SALE_ALREADY_PAID');
  });

  it('dos cobros simultáneos del saldo: uno entra y el otro 409', async () => {
    const { business, sale } = await setup();

    const results = await Promise.all([pay(business.admin, sale.id, '300.00'), pay(business.seller, sale.id, '300.00')]);

    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results.map((r) => r.body)));
    const current = await getSale(business, sale.id);
    assert.equal(current.paidAmount, '300.00');
    assert.equal(current.payments.length, 1);
  });

  it('un seller puede cobrar pero no anular', async () => {
    const { business, sale } = await setup();

    const created = await pay(business.seller, sale.id, '50.00');
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.payments[0].user.id, business.seller.id);

    assertError(await voidPayment(business.seller, created.body.payments[0].id), 403, 'FORBIDDEN');
    assert.equal((await getSale(business, sale.id)).paidAmount, '50.00');
  });

  it('anular un cobro recalcula lo pagado y el estado, y deja auditoría', async () => {
    const { business, sale } = await setup({
      payments: [
        { method: 'cash', amount: '100.00' },
        { method: 'debit', amount: '200.00' },
      ],
    });
    const [cash, debit] = sale.payments;

    const first = await voidPayment(business.admin, debit.id);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.paymentStatus, 'partial');
    assert.equal(first.body.paidAmount, '100.00');
    assert.deepEqual(
      first.body.payments.map((p) => p.status),
      ['active', 'voided'],
    );

    const [[row]] = await pool.query('SELECT voided_at, voided_by, void_reason FROM sale_payments WHERE id = ?', [
      debit.id,
    ]);
    assert.ok(row.voided_at);
    assert.equal(row.voided_by, business.admin.id);
    assert.equal(row.void_reason, 'Cargado por error');

    const second = await voidPayment(business.admin, cash.id);
    assert.equal(second.body.paymentStatus, 'pending');
    assert.equal(second.body.paidAmount, '0.00');
    assert.equal(second.body.balance, '300.00');
  });

  it('anular dos veces responde 409', async () => {
    const { business, sale } = await setup({ payments: [{ method: 'cash', amount: '100.00' }] });
    const { id } = sale.payments[0];
    assert.equal((await voidPayment(business.admin, id)).status, 200);

    assertError(await voidPayment(business.admin, id), 409, 'PAYMENT_ALREADY_VOIDED');
  });

  it('anular sin motivo responde 400', async () => {
    const { business, sale } = await setup({ payments: [{ method: 'cash', amount: '100.00' }] });

    assertError(await voidPayment(business.admin, sale.payments[0].id, { reason: 'x' }), 400, 'VALIDATION_ERROR');
  });

  it('un cobro o una venta de otro negocio responden 404', async () => {
    const { business, sale } = await setup({ payments: [{ method: 'cash', amount: '100.00' }] });
    const other = await createBusiness();

    assertError(await voidPayment(other.admin, sale.payments[0].id), 404, 'NOT_FOUND');
    assertError(await pay(other.admin, sale.id, '1.00'), 404, 'NOT_FOUND');
    assert.equal((await getSale(business, sale.id)).paidAmount, '100.00');
  });

  it('en una venta anulada no se cobra ni se anulan cobros', async () => {
    const { business, sale } = await setup({ payments: [{ method: 'cash', amount: '100.00' }] });
    await forceVoidSale(business, sale.id);

    assertError(await pay(business.admin, sale.id, '1.00'), 409, 'SALE_VOIDED');
    assertError(await voidPayment(business.admin, sale.payments[0].id), 409, 'SALE_VOIDED');
  });
});
