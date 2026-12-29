import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  createSale,
  forceVoidSale,
  request,
  stockMovement,
  voidMovement,
} from './helpers.js';
import * as dashboardService from '../src/services/dashboard-service.js';
import * as repository from '../src/repositories/dashboard-repository.js';
import { hideCosts } from '../src/utils/hide-costs.js';

const NOW = new Date('2026-03-10T15:00:00Z'); // 12:00 del 10/03 en Mendoza
const FROM = new Date('2026-03-10T03:00:00Z'); // 00:00 del 10/03
const TO = new Date('2026-03-11T03:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

const cash = (amount) => ({ method: 'cash', amount });
const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const sell = (extra = {}, variant = first) => createSale(business, [{ variantId: variant.id, quantity: 1 }], extra);
  const sellPaid = () => sell({ payments: [cash('100.00')] });
  return { business, product, first, second, sell, sellPaid };
}

async function stampSale(business, saleId, at) {
  await pool.query('UPDATE movements SET created_at = ? WHERE business_id = ? AND id = ?', [at, business.id, saleId]);
  await pool.query('UPDATE sale_payments SET created_at = ? WHERE business_id = ? AND sale_id = ?', [at, business.id, saleId]);
}

const stampMovement = (business, id, at) =>
  pool.query('UPDATE movements SET created_at = ? WHERE business_id = ? AND id = ?', [at, business.id, id]);

async function returnSale(business, saleId, variantId, extra = { resolution: 'refund', refundMethod: 'cash' }) {
  const res = await request(business.admin, 'POST', `/sales/${saleId}/returns`, {
    reason: 'No le gustó',
    items: [{ variantId, quantity: 1, damaged: false }],
    ...extra,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

const exchangeSale = (business, saleId, returned, replacement, amount = '50.00') =>
  returnSale(business, saleId, returned.id, {
    resolution: 'exchange',
    exchange: { items: [{ variantId: replacement.id, quantity: 1 }], payments: [cash(amount)] },
  });

// Compra de 1 unidad a $1000, con lo que se le agregue (pago, adicionales).
const buy = (business, variant, extra = {}) =>
  request(business.admin, 'POST', '/movements/stock-in', {
    reason: 'Compra de prueba',
    items: [{ variantId: variant.id, quantity: 1, unitCost: '1000' }],
    ...extra,
  }).then((res) => {
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  });

const stampPurchasePayments = (business, purchaseId, at) =>
  pool.query('UPDATE purchase_payments SET created_at = ? WHERE business_id = ? AND purchase_id = ?', [
    at,
    business.id,
    purchaseId,
  ]);

const setVariant = (business, variant, fields) =>
  pool.query('UPDATE variants SET ? WHERE business_id = ? AND id = ?', [fields, business.id, variant.id]);

const setThreshold = (business, threshold) =>
  pool.query('INSERT INTO business_settings (business_id, low_stock_threshold) VALUES (?, ?)', [business.id, threshold]);

describe('GET /dashboard con período', () => {
  before(startServer);
  after(stopServer);

  describe('resolvePeriodRange', () => {
    const expected = {
      today: '2026-03-10',
      week: '2026-03-04',
      month: '2026-02-09',
      quarter: '2025-12-11',
      year: '2025-03-11',
    };

    for (const [period, from] of Object.entries(expected)) {
      it(`${period}: desde las 00:00 de Mendoza del ${from} hasta el final de hoy`, () => {
        assert.deepEqual(dashboardService.resolvePeriodRange(period, NOW), {
          fromUtc: new Date(`${from}T03:00:00Z`),
          toUtc: TO,
        });
      });
    }

    it('el "hoy" es el de Mendoza: a las 02:00 UTC todavía es el día anterior', () => {
      const range = dashboardService.resolvePeriodRange('today', new Date('2026-03-11T02:00:00Z'));
      assert.deepEqual(range, { fromUtc: FROM, toUtc: TO });
    });
  });

  describe('countSalesBetween', () => {
    const count = (business) => repository.countSalesBetween(business.id, FROM, TO);

    it('cuenta pendientes, respeta los límites y excluye anuladas', async () => {
      const { business, sell, sellPaid } = await setup();
      const atStart = await sellPaid();
      const pending = await sell();
      const before = await sellPaid();
      const atEnd = await sellPaid();
      const voided = await sellPaid();
      await stampSale(business, atStart.id, FROM);
      await stampSale(business, pending.id, new Date('2026-03-11T02:59:59Z'));
      await stampSale(business, before.id, new Date('2026-03-10T02:59:59Z'));
      await stampSale(business, atEnd.id, TO);
      await stampSale(business, voided.id, NOW);
      await forceVoidSale(business, voided.id);
      assert.equal(await count(business), 2);
    });

    it('la venta generada por un cambio no cuenta; una devolución con reintegro no resta la venta', async () => {
      const { business, first, second, sellPaid } = await setup();
      await setVariant(business, second, { price: 150 });
      const changed = await sellPaid();
      const refunded = await sellPaid();
      await exchangeSale(business, changed.id, first, second);
      await returnSale(business, refunded.id, first.id);
      for (const sale of await allSales(business)) await stampSale(business, sale, NOW);
      assert.equal((await allSales(business)).length, 3);
      assert.equal(await count(business), 2);
    });

    it('no ve ventas de otro negocio', async () => {
      const a = await setup();
      const b = await setup();
      await stampSale(a.business, (await a.sellPaid()).id, NOW);
      assert.equal(await count(b.business), 0);
    });
  });

  describe('sumCollectedBetween', () => {
    const sum = (business) => repository.sumCollectedBetween(business.id, FROM, TO);

    it('suma cobros activos del período por fecha de cobro', async () => {
      const { business, sell, sellPaid } = await setup();
      const inside = await sellPaid();
      const partial = await sell({ payments: [cash('40.00')], delivered: false });
      const outside = await sellPaid();
      const voidedSale = await sellPaid();
      const voidedPayment = await sellPaid();
      for (const sale of [inside, partial, voidedSale, voidedPayment]) await stampSale(business, sale.id, NOW);
      await stampSale(business, outside.id, new Date('2026-03-09T15:00:00Z'));
      assert.equal((await voidMovement(business.admin, voidedSale.id)).status, 200);
      const [[payment]] = await pool.query('SELECT id FROM sale_payments WHERE business_id = ? AND sale_id = ?', [
        business.id,
        voidedPayment.id,
      ]);
      const res = await request(business.admin, 'POST', `/payments/${payment.id}/void`, { reason: 'Error de carga' });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(await sum(business), { collected: '140.00', refunded: '0.00' });
    });

    it('los reintegros salen de las devoluciones activas del período; una anulada no resta', async () => {
      const { business, first, sellPaid } = await setup();
      const old = await sellPaid();
      const other = await sellPaid();
      await stampSale(business, old.id, new Date('2026-03-01T15:00:00Z'));
      await stampSale(business, other.id, new Date('2026-03-01T15:00:00Z'));
      await stampMovement(business, (await returnSale(business, old.id, first.id)).id, NOW);
      const voided = await returnSale(business, other.id, first.id);
      await stampMovement(business, voided.id, NOW);
      assert.equal((await voidMovement(business.admin, voided.id)).status, 200);
      assert.deepEqual(await sum(business), { collected: '0.00', refunded: '100.00' });
    });

    it('en un cambio suma lo cobrado de la diferencia', async () => {
      const { business, first, second, sellPaid } = await setup();
      await setVariant(business, second, { price: 150 });
      const sale = await sellPaid();
      await stampSale(business, sale.id, new Date('2026-03-01T15:00:00Z'));
      await exchangeSale(business, sale.id, first, second);
      for (const id of await allSales(business)) {
        if (id !== sale.id) await stampSale(business, id, NOW);
      }
      const [[ret]] = await pool.query("SELECT id FROM movements WHERE business_id = ? AND type = 'return'", [business.id]);
      await stampMovement(business, ret.id, NOW);
      assert.deepEqual(await sum(business), { collected: '50.00', refunded: '0.00' });
    });
  });

  describe('compras', () => {
    const paid = (business) => repository.sumPurchasePaymentsBetween(business.id, FROM, TO);
    const debt = (business) => repository.sumPurchaseDebt(business.id);

    it('sumPurchasePaymentsBetween: pagos activos por fecha de pago, de mercadería y adicionales', async () => {
      const { business, first } = await setup();
      const inside = await buy(business, first, {
        payment: cash('300'),
        extraCosts: [{ concept: 'Envío', amount: '500', payment: cash('200') }],
      });
      const outside = await buy(business, first, { payment: cash('1000') });
      const voided = await buy(business, first, { payment: cash('900') });
      for (const id of [inside.id, voided.id]) await stampPurchasePayments(business, id, NOW);
      // La compra es de antes: manda la fecha del pago.
      await stampMovement(business, inside.id, new Date('2026-01-01T15:00:00Z'));
      await stampPurchasePayments(business, outside.id, TO);
      assert.equal((await voidMovement(business.admin, voided.id)).status, 200);
      assert.equal(await paid(business), '500.00');
    });

    it('sumPurchasePaymentsBetween: un pago anulado no suma', async () => {
      const { business, first } = await setup();
      const purchase = await buy(business, first, { payment: cash('300') });
      await stampPurchasePayments(business, purchase.id, NOW);
      const [[payment]] = await pool.query('SELECT id FROM purchase_payments WHERE business_id = ?', [business.id]);
      const res = await request(business.admin, 'POST', `/purchases/${purchase.id}/payments/${payment.id}/void`, {
        reason: 'Error de carga',
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(await paid(business), '0.00');
    });

    it('sumPurchaseDebt: mercadería + adicionales − pagado, solo compras activas con deuda', async () => {
      const { business, first } = await setup();
      await buy(business, first, { payment: cash('300'), extraCosts: [{ concept: 'Envío', amount: '500' }] }); // 1200
      await buy(business, first); // 1000
      await buy(business, first, { payment: cash('1000') }); // saldada
      const voided = await buy(business, first);
      assert.equal((await voidMovement(business.admin, voided.id)).status, 200);
      assert.deepEqual(await debt(business), { total: '2200.00', count: 2 });
    });

    it('un ingreso sin fila en purchases no suma deuda ni pagos', async () => {
      const { business, first } = await setup();
      const legacy = await buy(business, first);
      await pool.query('DELETE FROM purchases WHERE business_id = ? AND movement_id = ?', [business.id, legacy.id]);
      assert.deepEqual(await debt(business), { total: '0.00', count: 0 });
      assert.equal(await paid(business), '0.00');
    });
  });

  describe('sumStockValue', () => {
    it('stock × costo de variantes activas de productos activos', async () => {
      const { business, first, second } = await setup(); // 10 unidades a $50 cada variante
      const inactiveProduct = await createProduct(business);
      await setVariant(business, first, { stock: 3, cost: 200 });
      await setVariant(business, second, { active: 0 });
      await pool.query('UPDATE products SET active = 0 WHERE business_id = ? AND id = ?', [business.id, inactiveProduct.id]);
      assert.equal(await repository.sumStockValue(business.id), '600.00');
    });

    it('sin variantes vale 0.00', async () => {
      const business = await createBusiness();
      assert.equal(await repository.sumStockValue(business.id), '0.00');
    });
  });

  describe('findStockShortage', () => {
    async function stocks() {
      const base = await setup();
      const other = await createProduct(base.business);
      const variants = [base.first, base.second, ...other.variants];
      for (const [index, stock] of [0, 1, 2, 3].entries()) await setVariant(base.business, variants[index], { stock });
      return { ...base, variants };
    }
    const find = async (business, limit = 5) => {
      const { total, items } = await repository.findStockShortage(business.id, limit);
      return [total, items.map((item) => item.stock)];
    };

    it('sin configuración o con umbral 0 cuenta solo el stock 0', async () => {
      const { business } = await stocks();
      assert.deepEqual(await find(business), [1, [0]]);
      await setThreshold(business, 0);
      assert.deepEqual(await find(business), [1, [0]]);
    });

    it('con umbral 2 entran 0, 1 y 2; el total no depende del límite', async () => {
      const { business } = await stocks();
      await setThreshold(business, 2);
      assert.deepEqual(await find(business), [3, [0, 1, 2]]);
      assert.deepEqual(await find(business, 2), [3, [0, 1]]);
    });

    it('no cuentan variantes ni productos inactivos', async () => {
      const { business, variants } = await stocks();
      await setThreshold(business, 2);
      await setVariant(business, variants[0], { active: 0 });
      await pool.query('UPDATE products p JOIN variants v ON v.product_id = p.id SET p.active = 0 WHERE v.id = ?', [
        variants[3].id,
      ]);
      assert.deepEqual(await find(business), [1, [1]]);
    });
  });

  describe('endpoint', () => {
    const get = async (user, query = '') => {
      const res = await request(user, 'GET', `/dashboard${query}`);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return res.body;
    };
    const FORBIDDEN = ['collected', 'costsPaid', 'purchaseDebt', 'stockValue', 'stockShortage'];

    async function scenario() {
      const base = await setup();
      const { business, first, second, sellPaid, sell } = base;
      await sellPaid();
      const old = await sellPaid();
      await stampSale(business, old.id, daysAgo(100));
      for (let i = 0; i < 6; i += 1) await sell({}, second);
      await buy(business, first, { payment: cash('300') });
      return base;
    }

    it('admin: sin period es today; bloques period y current; los campos actuales siguen', async () => {
      const { business } = await scenario();
      const body = await get(business.admin);
      assert.deepEqual(body.period, { salesTotal: 7, collected: '100.00', costsPaid: '300.00' });
      assert.deepEqual(Object.keys(body.current).sort(), [
        'pendingCount',
        'pendingSales',
        'purchaseDebt',
        'stockShortage',
        'stockValue',
      ]);
      assert.equal(body.current.pendingCount, 6);
      assert.equal(body.current.pendingSales.length, 5);
      assert.deepEqual(body.current.pendingSales, body.pendingSales.slice(0, 5));
      assert.deepEqual(body.current.purchaseDebt, { total: '700.00', count: 1 });
      assert.match(body.current.stockValue, /^\d+\.\d{2}$/);
      assert.deepEqual(body.current.stockShortage, { total: 0, items: [] });
      for (const key of [
        'soldToday',
        'salesToday',
        'pendingCount',
        'pendingSales',
        'outOfStockCount',
        'lowStockCount',
        'lowStock',
        'recentMovements',
      ]) {
        assert.ok(key in body, `falta ${key}`);
      }
      assert.equal(body.pendingSales.length, 6);
    });

    it('admin: period=year incluye lo de hace 100 días; period=quarter no', async () => {
      const { business } = await scenario();
      assert.deepEqual((await get(business.admin, '?period=year')).period, {
        salesTotal: 8,
        collected: '200.00',
        costsPaid: '300.00',
      });
      assert.equal((await get(business.admin, '?period=quarter')).period.salesTotal, 7);
    });

    it('el neto negativo se devuelve con signo', async () => {
      const { business, first, sellPaid } = await setup();
      const sale = await sellPaid();
      await stampSale(business, sale.id, daysAgo(3));
      await returnSale(business, sale.id, first.id);
      assert.equal((await get(business.admin)).period.collected, '-100.00');
    });

    it('vendedor con period=year: solo ventas de hoy y pendientes', async () => {
      const { business } = await scenario();
      const body = await get(business.seller, '?period=year');
      assert.deepEqual(body.period, { salesTotal: 7 });
      assert.deepEqual(Object.keys(body.current).sort(), ['pendingCount', 'pendingSales']);
      assert.equal(body.current.pendingSales.length, 5);
      const text = JSON.stringify(body);
      for (const key of FORBIDDEN) assert.ok(!text.includes(`"${key}"`), `el vendedor recibió ${key}`);
      // Lo de antes se mantiene.
      assert.ok('lowStock' in body && 'outOfStockCount' in body);
    });

    it('vendedor: las consultas de costos ni siquiera se hacen', async () => {
      const { business } = await scenario();
      const queries = async (isAdmin) => {
        const original = pool.query.bind(pool);
        const seen = [];
        pool.query = (sql, ...args) => {
          seen.push(sql);
          return original(sql, ...args);
        };
        try {
          await dashboardService.getDashboard(business.id, new Date(), { period: 'year', isAdmin });
        } finally {
          pool.query = original;
        }
        return seen.join('\n');
      };
      const costly = [/purchase_payments/, /\$\.refundAmount/, /v\.stock \* v\.cost/, /sale_payments sp[\s\S]*sp\.created_at >=/];
      const admin = await queries(true);
      const seller = await queries(false);
      for (const pattern of costly) {
        assert.match(admin, pattern);
        assert.doesNotMatch(seller, pattern);
      }
    });

    it('hideCosts quita los campos nuevos al vendedor', () => {
      const data = Object.fromEntries(FORBIDDEN.map((key) => [key, '1.00']));
      assert.deepEqual(hideCosts({ role: 'seller' }, { period: data, salesTotal: 1 }), { period: {}, salesTotal: 1 });
    });

    it('period inválido: 400 VALIDATION_ERROR para los dos roles', async () => {
      const { business } = await setup();
      for (const user of [business.admin, business.seller]) {
        for (const value of ['decade', '']) {
          const res = await request(user, 'GET', `/dashboard?period=${value}`);
          assert.equal(res.status, 400, JSON.stringify(res.body));
          assert.equal(res.body.error.code, 'VALIDATION_ERROR');
        }
      }
    });
  });
});

async function allSales(business) {
  const [rows] = await pool.query('SELECT movement_id AS id FROM sales WHERE business_id = ? ORDER BY movement_id', [
    business.id,
  ]);
  return rows.map((row) => row.id);
}
