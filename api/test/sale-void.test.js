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
  lastMovementId,
  voidMovement,
  restoreMovement,
  createSale,
  getSale,
  request,
} from './helpers.js';

// Después de helpers, que es quien verifica que la base sea de test.
const { withTransaction } = await import('../src/config/db.js');
const { voidSaleInTransaction, restoreSaleInTransaction } = await import('../src/services/voids-service.js');

const stocks = (product) => product.variants.map((v) => v.stock);

// Venta de 300.00 (2 de la primera variante y 1 de la segunda) con 150.00 cobrados en dos pagos.
async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const sale = await createSale(
    business,
    [
      { variantId: first.id, quantity: 2 },
      { variantId: second.id, quantity: 1 },
    ],
    {
      delivered: false,
      payments: [
        { method: 'cash', amount: '100.00' },
        { method: 'debit', amount: '50.00' },
      ],
    },
  );
  return { business, product, first, second, sale, paymentIds: sale.payments.map((p) => p.id) };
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

async function paymentRows(saleId) {
  const [rows] = await pool.query(
    'SELECT id, status, voided_at, voided_by, void_reason FROM sale_payments WHERE sale_id = ? ORDER BY id',
    [saleId],
  );
  return rows;
}

const pay = (business, saleId, amount) =>
  request(business.admin, 'POST', `/sales/${saleId}/payments`, { method: 'cash', amount });

const deliver = (business, saleId) => request(business.admin, 'POST', `/sales/${saleId}/deliver`);

// Las devoluciones todavía no tienen endpoint: se insertan directo.
async function insertReturn(business, { refId, status = 'active', details = null }) {
  const voided = status === 'voided';
  await pool.query(
    `INSERT INTO movements
       (business_id, user_id, type, reason, movement_ref_id, details, status, voided_at, voided_by, void_reason)
     VALUES (?, ?, 'return', 'Devolución de prueba', ?, ?, ?, ?, ?, ?)`,
    [
      business.id,
      business.admin.id,
      refId,
      details ? JSON.stringify(details) : null,
      status,
      voided ? new Date() : null,
      voided ? business.admin.id : null,
      voided ? 'Prueba' : null,
    ],
  );
}

describe('anulación y recuperación de ventas', () => {
  before(startServer);
  after(stopServer);

  it('anular devuelve el stock y anula los cobros activos sin tocar paid_amount', async () => {
    const { business, product, sale, paymentIds } = await setup();

    const res = assertOk(await voidMovement(business.admin, sale.id));

    assert.equal(res.status, 'voided');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);
    assert.deepEqual(res.details.voidedPaymentIds, paymentIds);
    for (const row of await paymentRows(sale.id)) {
      assert.equal(row.status, 'voided');
      assert.equal(row.voided_by, business.admin.id);
      assert.equal(row.void_reason, `Anulación de la venta ${sale.number}`);
      assert.ok(row.voided_at);
    }
    const current = await getSale(business, sale.id);
    assert.equal(current.status, 'voided');
    assert.equal(current.paidAmount, '150.00');
    assert.equal(current.paymentStatus, 'partial');
  });

  it('recuperar baja el stock, reactiva los cobros y recalcula paid_amount', async () => {
    const { business, product, sale } = await setup();
    assertOk(await voidMovement(business.admin, sale.id));
    // Se desajusta a propósito para comprobar que se recalcula.
    await pool.query(`UPDATE sales SET paid_amount = 0, payment_status = 'pending' WHERE movement_id = ?`, [sale.id]);

    const res = assertOk(await restoreMovement(business.admin, sale.id));

    assert.equal(res.status, 'active');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [8, 9]);
    for (const row of await paymentRows(sale.id)) {
      assert.deepEqual(
        [row.status, row.voided_at, row.voided_by, row.void_reason],
        ['active', null, null, null],
      );
    }
    const current = await getSale(business, sale.id);
    assert.equal(current.paidAmount, '150.00');
    assert.equal(current.paymentStatus, 'partial');
  });

  it('un cobro anulado antes que la venta no se reactiva al recuperarla', async () => {
    const { business, sale, paymentIds } = await setup();
    const [kept, voidedBefore] = paymentIds;
    assertOk(await request(business.admin, 'POST', `/payments/${voidedBefore}/void`, { reason: 'Error de carga' }));

    const voided = assertOk(await voidMovement(business.admin, sale.id));
    assert.deepEqual(voided.details.voidedPaymentIds, [kept]);
    assertOk(await restoreMovement(business.admin, sale.id));

    const rows = await paymentRows(sale.id);
    assert.deepEqual(
      rows.map((row) => [row.id, row.status, row.void_reason]),
      [
        [kept, 'active', null],
        [voidedBefore, 'voided', 'Error de carga'],
      ],
    );
    assert.equal((await getSale(business, sale.id)).paidAmount, '100.00');
  });

  it('anula y recupera una venta sin cobros', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const sale = await createSale(business, [{ variantId: product.variants[0].id, quantity: 1 }], { delivered: false });

    assert.deepEqual(assertOk(await voidMovement(business.admin, sale.id)).details.voidedPaymentIds, []);
    assertOk(await restoreMovement(business.admin, sale.id));

    assert.equal((await getSale(business, sale.id)).paymentStatus, 'pending');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [9, 10]);
  });

  it('no recupera sin stock, y no cambia nada', async () => {
    const { business, product, first, sale } = await setup();
    assertOk(await voidMovement(business.admin, sale.id));
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 9 }]);

    const res = await restoreMovement(business.admin, sale.id);

    assertError(res, 409, 'INSUFFICIENT_STOCK');
    assert.deepEqual(res.body.error.details, [{ variantId: first.id, name: 'Remera · S', available: 1, requested: 2 }]);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [1, 10]);
    assert.ok((await paymentRows(sale.id)).every((row) => row.status === 'voided'));
    const movement = await getMovement(business, sale.id);
    assert.equal(movement.status, 'voided');
    assert.equal(movement.audit.length, 1);
  });

  it('no recupera una venta si la creación del producto está anulada', async () => {
    const { business, sale } = await setup();
    const creationId = await lastMovementId(business, 'product_create');
    assertOk(await voidMovement(business.admin, sale.id));
    assertOk(await voidMovement(business.admin, creationId));

    assertError(await restoreMovement(business.admin, sale.id), 409, 'PRODUCT_VOIDED');
  });

  it('un seller no puede anular ni recuperar una venta', async () => {
    const { business, sale } = await setup();

    assertError(await voidMovement(business.seller, sale.id), 403, 'FORBIDDEN');
    assertOk(await voidMovement(business.admin, sale.id));
    assertError(await restoreMovement(business.seller, sale.id), 403, 'FORBIDDEN');
  });

  it('responde 404 para una venta de otro negocio', async () => {
    const { business, sale } = await setup();
    const other = await createBusiness();

    assertError(await voidMovement(other.admin, sale.id), 404, 'NOT_FOUND');
    assertOk(await voidMovement(business.admin, sale.id));
    assertError(await restoreMovement(other.admin, sale.id), 404, 'NOT_FOUND');
  });

  it('no cobra ni entrega una venta anulada, y sí después de recuperarla', async () => {
    const { business, sale, paymentIds } = await setup();
    assertOk(await voidMovement(business.admin, sale.id));

    assertError(await pay(business, sale.id, '10.00'), 409, 'SALE_VOIDED');
    assertError(await deliver(business, sale.id), 409, 'SALE_VOIDED');
    assertError(
      await request(business.admin, 'POST', `/payments/${paymentIds[0]}/void`, { reason: 'Prueba' }),
      409,
      'SALE_VOIDED',
    );

    assertOk(await restoreMovement(business.admin, sale.id));
    assert.equal((await pay(business, sale.id, '10.00')).status, 201);
    assertOk(await deliver(business, sale.id));
  });

  it('rechaza una doble anulación y recuperar una venta activa', async () => {
    const { business, product, sale } = await setup();

    assertError(await restoreMovement(business.admin, sale.id), 409, 'NOT_VOIDED');
    assertOk(await voidMovement(business.admin, sale.id));
    assertError(await voidMovement(business.admin, sale.id), 409, 'ALREADY_VOIDED');

    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);
  });

  it('la venta anulada aparece en la papelera', async () => {
    const { business, sale } = await setup();
    assertOk(await voidMovement(business.admin, sale.id));

    const trash = assertOk(await request(business.admin, 'GET', '/movements/trash?type=sale'));

    assert.equal(trash.total, 1);
    assert.equal(trash.items[0].id, sale.id);
    assert.equal(trash.items[0].voided.by.id, business.admin.id);
  });

  it('guarda en audit la anulación y la recuperación, y se puede repetir el ciclo', async () => {
    const { business, product, sale, paymentIds } = await setup();

    assertOk(await voidMovement(business.admin, sale.id, { reason: 'Duplicada' }));
    assertOk(await restoreMovement(business.admin, sale.id, { reason: 'No era' }));
    const again = assertOk(await voidMovement(business.admin, sale.id, { reason: 'Sí era' }));

    assert.deepEqual(
      again.audit.map((entry) => [entry.action, entry.reason, entry.by.id]),
      [
        ['void', 'Duplicada', business.admin.id],
        ['restore', 'No era', business.admin.id],
        ['void', 'Sí era', business.admin.id],
      ],
    );
    assert.deepEqual(again.details.voidedPaymentIds, paymentIds);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [10, 10]);
  });

  it('no anula una venta con devoluciones activas', async () => {
    const { business, product, sale } = await setup();
    await insertReturn(business, { refId: sale.id });

    assertError(await voidMovement(business.admin, sale.id), 409, 'SALE_HAS_RETURNS');

    assert.deepEqual(stocks(await getProduct(business, product.id)), [8, 9]);
    assert.ok((await paymentRows(sale.id)).every((row) => row.status === 'active'));
  });

  it('una devolución anulada no impide anular la venta', async () => {
    const { business, sale } = await setup();
    await insertReturn(business, { refId: sale.id, status: 'voided' });

    assertOk(await voidMovement(business.admin, sale.id));
  });

  it('no anula la venta de un cambio con su devolución activa', async () => {
    const { business, second, sale } = await setup();
    const exchange = await createSale(business, [{ variantId: second.id, quantity: 1 }]);
    await insertReturn(business, { refId: sale.id, details: { exchangeSaleId: exchange.id } });

    assertError(await voidMovement(business.admin, exchange.id), 409, 'EXCHANGE_SALE');

    assert.equal((await getSale(business, exchange.id)).status, 'active');
  });

  it('no recupera directamente la venta de un cambio, aunque su devolución esté anulada', async () => {
    const { business, second, sale } = await setup();
    const exchange = await createSale(business, [{ variantId: second.id, quantity: 1 }]);
    assertOk(await voidMovement(business.admin, exchange.id));
    await insertReturn(business, { refId: sale.id, status: 'voided', details: { exchangeSaleId: exchange.id } });

    const res = await restoreMovement(business.admin, exchange.id);

    assertError(res, 409, 'EXCHANGE_SALE');
    assert.equal(res.body.error.message, 'Recuperá la devolución que la generó');
    assert.equal((await getSale(business, exchange.id)).status, 'voided');
  });

  it('las funciones internas anulan y recuperan la venta de un cambio en una transacción ajena', async () => {
    const { business, product, second, sale } = await setup();
    const exchange = await createSale(business, [{ variantId: second.id, quantity: 1 }]);
    await insertReturn(business, { refId: sale.id, details: { exchangeSaleId: exchange.id } });
    const user = { id: business.admin.id, businessId: business.id };
    const inTransaction = (fn) => withTransaction(fn, { readCommitted: true });

    await inTransaction((conn) => voidSaleInTransaction(conn, user, exchange.id, 'Desde la devolución'));
    assert.equal((await getSale(business, exchange.id)).status, 'voided');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [8, 9]);

    // Si la transacción de afuera falla, la recuperación también se revierte.
    await assert.rejects(
      inTransaction(async (conn) => {
        await restoreSaleInTransaction(conn, user, exchange.id);
        throw new Error('falla posterior');
      }),
      /falla posterior/,
    );
    assert.equal((await getSale(business, exchange.id)).status, 'voided');

    await inTransaction((conn) => restoreSaleInTransaction(conn, user, exchange.id));
    assert.equal((await getSale(business, exchange.id)).status, 'active');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [8, 8]);
  });
});
