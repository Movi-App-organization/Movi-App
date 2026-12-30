import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  createSale,
  request,
  voidMovement,
} from './helpers.js';
import { businessDay } from '../src/services/dashboard-service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);
const day = (days = 0) => businessDay(daysAgo(days));
const today = () => `from=${day()}&to=${day()}`;
const week = () => `from=${day(6)}&to=${day()}`;
const cash = (amount) => ({ method: 'cash', amount });

const sum = (items) => items.reduce((total, item) => total + Number(item.periodAmount), 0).toFixed(2);
const ids = (items) => items.map((item) => item.id).sort((a, b) => a - b);
const sorted = (...movements) => ids(movements);

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const sell = (extra = {}, variant = first) => createSale(business, [{ variantId: variant.id, quantity: 1 }], extra);
  const sellPaid = () => sell({ payments: [cash('100.00')] });
  return { business, product, first, second, sell, sellPaid };
}

async function get(user, path) {
  const res = await request(user, 'GET', path);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

async function post(business, path, body) {
  const res = await request(business.admin, 'POST', path, body);
  assert.ok(res.status === 200 || res.status === 201, JSON.stringify(res.body));
  return res.body;
}

const stampMovement = (business, id, at) =>
  pool.query('UPDATE movements SET created_at = ? WHERE business_id = ? AND id = ?', [at, business.id, id]);
const stampSalePayments = (business, saleId, at) =>
  pool.query('UPDATE sale_payments SET created_at = ? WHERE business_id = ? AND sale_id = ?', [at, business.id, saleId]);
const stampPurchasePayments = (business, purchaseId, at) =>
  pool.query('UPDATE purchase_payments SET created_at = ? WHERE business_id = ? AND purchase_id = ?', [
    at,
    business.id,
    purchaseId,
  ]);

const refund = (business, saleId, variantId) =>
  post(business, `/sales/${saleId}/returns`, {
    reason: 'No le gustó',
    items: [{ variantId, quantity: 1, damaged: false }],
    resolution: 'refund',
    refundMethod: 'cash',
  });

const exchange = (business, saleId, returned, replacement) =>
  post(business, `/sales/${saleId}/returns`, {
    reason: 'Otro modelo',
    items: [{ variantId: returned.id, quantity: 1, damaged: false }],
    resolution: 'exchange',
    exchange: { items: [{ variantId: replacement.id, quantity: 1 }], payments: [cash('50.00')] },
  });

const buy = (business, variant, payment) =>
  post(business, '/movements/stock-in', {
    reason: 'Compra de prueba',
    items: [{ variantId: variant.id, quantity: 1, unitCost: '1000' }],
    payment: cash(payment),
  });

// Ventas de hoy y de antes, con cobros, un cambio, un reintegro y una anulada.
async function salesScenario() {
  const base = await setup();
  const { business, first, second, sell, sellPaid } = base;
  await pool.query('UPDATE variants SET price = 150 WHERE business_id = ? AND id = ?', [business.id, second.id]);

  const paidToday = await sellPaid();
  const oldPaidToday = await sellPaid();
  await stampMovement(business, oldPaidToday.id, daysAgo(1));
  const paidYesterday = await sellPaid();
  await stampSalePayments(business, paidYesterday.id, daysAgo(1));
  const unpaid = await sell();
  const threeDaysAgo = await sellPaid();
  await stampMovement(business, threeDaysAgo.id, daysAgo(3));
  await stampSalePayments(business, threeDaysAgo.id, daysAgo(3));

  const changed = await sellPaid();
  const change = await exchange(business, changed.id, first, second);
  const refunded = await sellPaid();
  await stampMovement(business, refunded.id, daysAgo(20));
  await stampSalePayments(business, refunded.id, daysAgo(20));
  const refundMovement = await refund(business, refunded.id, first.id);

  const voided = await sellPaid();
  assert.equal((await voidMovement(business.admin, voided.id)).status, 200);

  return {
    ...base,
    paidToday,
    oldPaidToday,
    paidYesterday,
    unpaid,
    threeDaysAgo,
    changed,
    replacement: change.exchangeSale,
    refundMovement,
    voided,
  };
}

describe('filtros de las listas del dashboard', () => {
  before(startServer);
  after(stopServer);

  describe('GET /movements?collected=1', () => {
    it('manda la fecha de cobro: venta de ayer cobrada hoy sí; venta de hoy cobrada ayer no', async () => {
      const s = await salesScenario();
      const { items, total } = await get(s.business.admin, `/movements?collected=1&${today()}`);
      assert.deepEqual(ids(items), sorted(s.paidToday, s.oldPaidToday, s.changed, s.replacement, s.refundMovement));
      assert.equal(total, 5);
      const amount = Object.fromEntries(items.map((item) => [item.id, item.periodAmount]));
      assert.equal(amount[s.replacement.id], '50.00');
      assert.equal(amount[s.refundMovement.id], '-100.00');
      assert.equal(amount[s.oldPaidToday.id], '100.00');
    });

    for (const [period, range] of [['today', today], ['week', week]]) {
      it(`${period}: periodTotal y la suma de las filas son period.collected`, async () => {
        const s = await salesScenario();
        const { period: block } = await get(s.business.admin, `/dashboard?period=${period}`);
        const list = await get(s.business.admin, `/movements?collected=1&${range()}&limit=100`);
        assert.equal(list.periodTotal, block.collected);
        assert.equal(sum(list.items), block.collected);
      });
    }

    it('periodTotal es de todo el filtro, no de la página, y puede ser negativo', async () => {
      const s = await salesScenario();
      const page = await get(s.business.admin, `/movements?collected=1&${today()}&limit=1`);
      const all = await get(s.business.admin, `/movements?collected=1&${today()}`);
      assert.equal(page.items.length, 1);
      assert.equal(page.periodTotal, all.periodTotal);
      const returns = await get(s.business.admin, `/movements?collected=1&type=return&${today()}`);
      assert.equal(returns.periodTotal, '-100.00');
    });

    it('las ventas anuladas y los cobros anulados nunca aparecen, ni con status=all', async () => {
      const s = await salesScenario();
      const [[payment]] = await pool.query('SELECT id FROM sale_payments WHERE business_id = ? AND sale_id = ?', [
        s.business.id,
        s.paidToday.id,
      ]);
      await post(s.business, `/payments/${payment.id}/void`, { reason: 'Error de carga' });
      const { items } = await get(s.business.admin, `/movements?collected=1&status=all&${today()}`);
      assert.ok(!ids(items).includes(s.voided.id));
      assert.ok(!ids(items).includes(s.paidToday.id));
      assert.equal((await get(s.business.admin, `/movements?collected=1&status=voided&${today()}`)).total, 0);
    });

    it('una devolución anulada no aparece', async () => {
      const s = await salesScenario();
      assert.equal((await voidMovement(s.business.admin, s.refundMovement.id)).status, 200);
      const { items } = await get(s.business.admin, `/movements?collected=1&status=all&${today()}`);
      assert.ok(!ids(items).includes(s.refundMovement.id));
    });

    it('cada negocio ve solo lo suyo', async () => {
      await salesScenario();
      const other = await createBusiness();
      const list = await get(other.admin, `/movements?collected=1&${today()}`);
      assert.deepEqual([list.total, list.periodTotal], [0, '0.00']);
    });
  });

  describe('GET /movements?purchasePaid=1', () => {
    async function purchases() {
      const base = await setup();
      const { business, first } = base;
      const paidToday = await buy(business, first, '300');
      const oldPaidToday = await buy(business, first, '200');
      await stampMovement(business, oldPaidToday.id, daysAgo(1));
      const paidYesterday = await buy(business, first, '900');
      await stampPurchasePayments(business, paidYesterday.id, daysAgo(1));
      const voided = await buy(business, first, '800');
      assert.equal((await voidMovement(business.admin, voided.id)).status, 200);
      return { ...base, paidToday, oldPaidToday, paidYesterday, voided };
    }

    it('manda la fecha de pago y periodTotal es period.costsPaid', async () => {
      const p = await purchases();
      for (const [period, range] of [['today', today], ['week', week]]) {
        const { period: block } = await get(p.business.admin, `/dashboard?period=${period}`);
        const list = await get(p.business.admin, `/movements?purchasePaid=1&status=all&${range()}`);
        assert.equal(list.periodTotal, block.costsPaid);
        assert.equal(sum(list.items), block.costsPaid);
      }
      const { items } = await get(p.business.admin, `/movements?purchasePaid=1&${today()}`);
      assert.deepEqual(ids(items), sorted(p.paidToday, p.oldPaidToday));
    });

    it('un pago anulado no cuenta', async () => {
      const p = await purchases();
      const [[payment]] = await pool.query('SELECT id FROM purchase_payments WHERE business_id = ? AND purchase_id = ?', [
        p.business.id,
        p.paidToday.id,
      ]);
      await post(p.business, `/purchases/${p.paidToday.id}/payments/${payment.id}/void`, { reason: 'Error de carga' });
      const list = await get(p.business.admin, `/movements?purchasePaid=1&${today()}`);
      assert.deepEqual([ids(list.items), list.periodTotal], [sorted(p.oldPaidToday), '200.00']);
    });
  });

  describe('GET /movements?excludeExchange=1', () => {
    for (const [period, range] of [['today', today], ['week', week]]) {
      it(`${period}: la cantidad de ventas es period.salesTotal`, async () => {
        const s = await salesScenario();
        for (const user of [s.business.admin, s.business.seller]) {
          // El vendedor siempre ve hoy en el dashboard.
          if (user === s.business.seller && period !== 'today') continue;
          const { period: block } = await get(user, `/dashboard?period=${period}`);
          const list = await get(user, `/movements?type=sale&status=active&excludeExchange=1&${range()}&limit=100`);
          assert.equal(list.total, block.salesTotal);
          assert.ok(!ids(list.items).includes(s.replacement.id));
          assert.ok(!ids(list.items).includes(s.voided.id));
        }
      });
    }

    it('sin el filtro la venta del cambio sigue apareciendo', async () => {
      const s = await salesScenario();
      const list = await get(s.business.admin, `/movements?type=sale&${today()}&limit=100`);
      assert.ok(ids(list.items).includes(s.replacement.id));
      assert.ok(!('periodTotal' in list));
      assert.ok(!('periodAmount' in list.items[0]));
    });
  });

  describe('GET /products?stock=low', () => {
    async function stocks(threshold) {
      const base = await setup();
      const { business, first, second } = base;
      const other = await createProduct(business);
      const inactive = await createProduct(business);
      const set = (variant, fields) =>
        pool.query('UPDATE variants SET ? WHERE business_id = ? AND id = ?', [fields, business.id, variant.id]);
      await set(first, { stock: 0 });
      await set(second, { stock: 2 });
      await set(other.variants[0], { stock: 1 });
      await set(other.variants[1], { stock: 0, active: 0 });
      await set(inactive.variants[0], { stock: 0 });
      await pool.query('UPDATE products SET active = 0 WHERE business_id = ? AND id = ?', [business.id, inactive.id]);
      if (threshold !== undefined) {
        await pool.query('INSERT INTO business_settings (business_id, low_stock_threshold) VALUES (?, ?)', [
          business.id,
          threshold,
        ]);
      }
      return { ...base, other, inactive };
    }

    it('lista productos y shortageCount es stockShortage.total', async () => {
      const s = await stocks(2);
      const list = await get(s.business.admin, '/products?stock=low');
      const { current } = await get(s.business.admin, '/dashboard');
      assert.deepEqual(ids(list.items), sorted(s.product, s.other));
      assert.equal(list.total, 2);
      assert.equal(list.shortageCount, 3);
      assert.equal(list.shortageCount, current.stockShortage.total);
      const paged = await get(s.business.admin, '/products?stock=low&limit=1');
      assert.deepEqual([paged.total, paged.shortageCount, paged.items.length], [2, 3, 1]);
    });

    for (const threshold of [undefined, 0]) {
      it(`umbral ${threshold ?? 'sin configurar'}: solo cuenta el stock 0`, async () => {
        const s = await stocks(threshold);
        const list = await get(s.business.admin, '/products?stock=low');
        const { current } = await get(s.business.admin, '/dashboard');
        assert.deepEqual([ids(list.items), list.shortageCount], [[s.product.id], 1]);
        assert.equal(list.shortageCount, current.stockShortage.total);
      });
    }

    it('el vendedor lo puede usar, como el resto de /products', async () => {
      const s = await stocks(2);
      assert.equal((await get(s.business.seller, '/products?stock=low')).shortageCount, 3);
    });

    it('stock=out sigue igual', async () => {
      const s = await stocks(2);
      const list = await get(s.business.admin, '/products?stock=out');
      assert.deepEqual(ids(list.items), sorted(s.product, s.inactive));
      assert.ok(!('shortageCount' in list));
    });
  });

  describe('errores', () => {
    const fails = async (user, path, status, code) => {
      const res = await request(user, 'GET', path);
      assert.equal(res.status, status, `${path}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, code);
    };

    it('el vendedor recibe 403 con collected y purchasePaid', async () => {
      const business = await createBusiness();
      for (const path of ['/movements?collected=1', '/movements?purchasePaid=1']) {
        await fails(business.seller, path, 403, 'FORBIDDEN');
      }
    });

    it('valores inválidos o filtros que no van juntos: 400', async () => {
      const business = await createBusiness();
      for (const path of [
        '/movements?collected=0',
        '/movements?collected=',
        '/movements?purchasePaid=true',
        '/movements?excludeExchange=2',
        '/movements?collected=1&purchasePaid=1',
        '/products?stock=lowest',
      ]) {
        await fails(business.admin, path, 400, 'VALIDATION_ERROR');
      }
    });
  });
});
