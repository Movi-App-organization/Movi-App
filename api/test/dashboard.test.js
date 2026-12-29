import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  createSale,
  getSale,
  forceVoidSale,
  request,
  stockMovement,
} from './helpers.js';
import { getDashboard, businessDay } from '../src/services/dashboard-service.js';

// Día de prueba: 10/03/2026 en Mendoza (UTC−3) = del 10/03 03:00 UTC al 11/03 03:00 UTC.
const D10_NOON = new Date('2026-03-10T15:00:00Z'); // 12:00 en Mendoza
const D11_NOON = new Date('2026-03-11T15:00:00Z');

const cash = (amount) => [{ method: 'cash', amount }];

// Fija el momento de creación, cobros y entrega de una venta (la API siempre usa "ahora").
async function stamp(business, saleId, iso) {
  const at = new Date(iso);
  await pool.query('UPDATE movements SET created_at = ? WHERE business_id = ? AND id = ?', [at, business.id, saleId]);
  await pool.query('UPDATE sale_payments SET created_at = ? WHERE business_id = ? AND sale_id = ?', [at, business.id, saleId]);
  await pool.query('UPDATE sales SET delivered_at = ? WHERE business_id = ? AND movement_id = ? AND delivered_at IS NOT NULL', [
    at,
    business.id,
    saleId,
  ]);
}

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const sell = (extra, variant = first, quantity = 1) =>
    createSale(business, [{ variantId: variant.id, quantity }], extra);
  return { business, product, first, second, sell, dash: (now = D10_NOON) => getDashboard(business.id, now) };
}

describe('GET /dashboard (Fase 6)', () => {
  before(startServer);
  after(stopServer);

  it('businessDay: el día es el de Mendoza, no el de UTC', () => {
    assert.equal(businessDay(new Date('2026-03-11T02:59:59Z')), '2026-03-10');
    assert.equal(businessDay(new Date('2026-03-11T03:00:00Z')), '2026-03-11');
    assert.equal(businessDay(new Date('2026-03-10T03:00:00Z')), '2026-03-10');
    assert.equal(businessDay(new Date('2026-03-10T02:59:59Z')), '2026-03-09');
  });

  it('venta finalizada en el momento: suma hoy y no es pendiente', async () => {
    const { business, sell } = await setup();
    const sale = await sell({ payments: cash('100.00') });
    const res = await request(business.admin, 'GET', '/dashboard');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.soldToday, sale.total);
    assert.equal(res.body.salesToday, 1);
    assert.equal(res.body.pendingCount, 0);
    assert.deepEqual(res.body.pendingSales, []);
    assert.equal(res.body.outOfStockCount, 0);
    assert.equal(res.body.recentMovements[0].id, sale.id);
  });

  it('ventas pendientes (sin cobrar, sin entregar, cobro parcial): no suman y se listan, la más nueva primero', async () => {
    const { business, sell, dash } = await setup();
    const unpaid = await sell({});
    const undelivered = await sell({ payments: cash('100.00'), delivered: false });
    const partial = await sell({ payments: cash('40.00'), delivered: false });
    for (const sale of [unpaid, undelivered, partial]) await stamp(business, sale.id, '2026-03-10T15:00:00Z');
    await pool.query('UPDATE movements SET created_at = ? WHERE business_id = ? AND id = ?', [new Date('2026-03-10T16:00:00Z'), business.id, partial.id]);

    const d = await dash();
    assert.equal(d.soldToday, '0.00');
    assert.equal(d.salesToday, 0);
    assert.equal(d.pendingCount, 3);
    assert.equal(d.pendingSales[0].id, partial.id);
    assert.deepEqual(d.pendingSales[0], {
      id: partial.id,
      ref: partial.number,
      customerName: 'Juana Pérez',
      paymentStatus: 'partial',
      deliveryStatus: 'pending',
      isBackorder: false,
      pendingItems: [],
      balance: '60.00',
      createdAt: new Date('2026-03-10T16:00:00Z'),
    });
    assert.equal(d.pendingSales.find((s) => s.id === unpaid.id).paymentStatus, 'pending');
    assert.equal(d.pendingSales.find((s) => s.id === undelivered.id).balance, '0.00');
  });

  it('vendida el lunes y terminada de pagar el martes: suma el martes', async () => {
    const { business, sell, dash } = await setup();
    const sale = await sell({ payments: cash('30.00') });
    const rest = await request(business.admin, 'POST', `/sales/${sale.id}/payments`, { method: 'cash', amount: '70.00' });
    assert.equal(rest.status, 201, JSON.stringify(rest.body));
    // Creada y primer cobro el lunes 09/03; el último cobro el martes 10/03.
    await stamp(business, sale.id, '2026-03-09T15:00:00Z');
    await pool.query("UPDATE sale_payments SET created_at = ? WHERE business_id = ? AND sale_id = ? AND amount = 70", [
      new Date('2026-03-10T15:00:00Z'),
      business.id,
      sale.id,
    ]);
    assert.equal((await dash(new Date('2026-03-09T15:00:00Z'))).salesToday, 0);
    const tuesday = await dash(D10_NOON);
    assert.equal(tuesday.salesToday, 1);
    assert.equal(tuesday.soldToday, '100.00');
  });

  it('cobrada el lunes y entregada el martes: suma el martes', async () => {
    const { business, sell, dash } = await setup();
    const sale = await sell({ payments: cash('100.00'), delivered: false });
    await stamp(business, sale.id, '2026-03-09T15:00:00Z');
    const delivered = await request(business.admin, 'POST', `/sales/${sale.id}/deliver`);
    assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
    await pool.query('UPDATE sales SET delivered_at = ? WHERE business_id = ? AND movement_id = ?', [new Date('2026-03-10T15:00:00Z'), business.id, sale.id]);
    assert.equal((await dash(new Date('2026-03-09T20:00:00Z'))).salesToday, 0);
    assert.equal((await dash(D10_NOON)).salesToday, 1);
    assert.equal((await dash(D11_NOON)).salesToday, 0);
  });

  it('venta anulada: no suma, no es pendiente', async () => {
    const { business, sell, dash } = await setup();
    const paid = await sell({ payments: cash('100.00') });
    const pending = await sell({});
    await forceVoidSale(business, paid.id);
    await forceVoidSale(business, pending.id);
    const d = await getDashboard(business.id, new Date());
    assert.equal(d.salesToday, 0);
    assert.equal(d.pendingCount, 0);
    void dash;
  });

  it('venta de total $0 entregada: cuenta como venta de $0', async () => {
    const { business, first } = await setup();
    await createSale(business, [{ variantId: first.id, quantity: 1 }], { discount: '100.00' });
    const d = await getDashboard(business.id, new Date());
    assert.equal(d.salesToday, 1);
    assert.equal(d.soldToday, '0.00');
  });

  it('un cobro anulado: la venta deja de estar finalizada', async () => {
    const { business, sell } = await setup();
    const sale = await sell({ payments: cash('100.00') });
    const paymentId = (await getSale(business, sale.id)).payments[0].id;
    const voided = await request(business.admin, 'POST', `/payments/${paymentId}/void`, { reason: 'Error de carga' });
    assert.equal(voided.status, 200, JSON.stringify(voided.body));
    const d = await getDashboard(business.id, new Date());
    assert.equal(d.salesToday, 0);
    assert.equal(d.soldToday, '0.00');
    assert.equal(d.pendingCount, 1);
  });

  it('una devolución no resta; la venta de reemplazo del cambio cuenta como venta (decisión 1)', async () => {
    const { business, first, second, sell } = await setup();
    await pool.query('UPDATE variants SET price = 150 WHERE id = ?', [second.id]);
    const sale = await sell({ payments: cash('100.00') });
    const refund = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'No le gustó',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'refund',
      refundMethod: 'cash',
    });
    assert.equal(refund.status, 201, JSON.stringify(refund.body));
    let d = await getDashboard(business.id, new Date());
    assert.deepEqual([d.soldToday, d.salesToday], ['100.00', 1]);

    const other = await sell({ payments: cash('100.00') });
    const exchange = await request(business.admin, 'POST', `/sales/${other.id}/returns`, {
      reason: 'Otro modelo',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }], payments: cash('50.00') },
    });
    assert.equal(exchange.status, 201, JSON.stringify(exchange.body));
    d = await getDashboard(business.id, new Date());
    // 100 + 100 + 50 de diferencia cobrada en el reemplazo.
    assert.deepEqual([d.soldToday, d.salesToday], ['250.00', 3]);
  });

  it('medianoche de Mendoza: 23:59:59 es de ese día y 00:00:00 es del siguiente', async () => {
    const { business, sell } = await setup();
    const before = await sell({ payments: cash('100.00') });
    const after = await sell({ payments: cash('100.00') });
    await stamp(business, before.id, '2026-03-11T02:59:59Z'); // 23:59:59 del 10/03
    await stamp(business, after.id, '2026-03-11T03:00:00Z'); // 00:00:00 del 11/03

    const d10 = await getDashboard(business.id, D10_NOON);
    const d11 = await getDashboard(business.id, D11_NOON);
    assert.deepEqual([d10.salesToday, d11.salesToday], [1, 1]);
    // "Ahora" justo en el límite también respeta el día del negocio.
    assert.equal((await getDashboard(business.id, new Date('2026-03-11T02:59:59Z'))).salesToday, 1);
    assert.equal((await getDashboard(business.id, new Date('2026-03-11T03:00:00Z'))).salesToday, 1);
    // Misma hora UTC, día distinto de Mendoza: 01:00 UTC del 11/03 todavía es el 10/03 a la noche.
    assert.equal(businessDay(new Date('2026-03-11T01:00:00Z')), '2026-03-10');
  });

  it('sin stock: variantes activas de productos activos en 0, cada una por separado', async () => {
    const { business, product, first, second } = await setup();
    const none = await createProduct(business);
    const partial = await createProduct(business);
    const inactive = await createProduct(business);
    await pool.query('UPDATE variants SET stock = 0 WHERE business_id = ? AND product_id = ?', [business.id, none.id]);
    await pool.query('UPDATE variants SET stock = 0 WHERE id = ?', [partial.variants[0].id]);
    await pool.query('UPDATE variants SET stock = 0 WHERE business_id = ? AND product_id = ?', [business.id, inactive.id]);
    await pool.query('UPDATE products SET active = 0 WHERE business_id = ? AND id = ?', [business.id, inactive.id]);

    // Las dos de `none` y una de `partial`.
    assert.equal((await getDashboard(business.id)).outOfStockCount, 3);
    // Sacar el stock del producto que quedaba suma sus dos variantes. Reponer una resta una.
    await pool.query('UPDATE variants SET stock = 0 WHERE business_id = ? AND product_id = ?', [business.id, product.id]);
    assert.equal((await getDashboard(business.id)).outOfStockCount, 5);
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 5 }]);
    assert.equal((await getDashboard(business.id)).outOfStockCount, 4);
    void second;
  });

  it('recentMovements: 6 como máximo, con anulados y con la forma de la Fase 4', async () => {
    const { business, first, sell } = await setup();
    for (let i = 0; i < 4; i += 1) await sell({ payments: cash('100.00') });
    const voidable = await sell({});
    await forceVoidSale(business, voidable.id);
    for (let i = 0; i < 3; i += 1) await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1 }]);

    const d = await getDashboard(business.id);
    assert.equal(d.recentMovements.length, 6);
    const ids = d.recentMovements.map((m) => m.id);
    assert.deepEqual(ids, [...ids].sort((a, b) => b - a));
    assert.ok(d.recentMovements.some((m) => m.status === 'voided'));
    for (const key of ['id', 'ref', 'type', 'status', 'detail', 'amount', 'units', 'userName', 'createdAt', 'customerName', 'paymentStatus', 'deliveryStatus', 'balance']) {
      assert.ok(key in d.recentMovements[0], `falta ${key}`);
    }
  });

  it('pendingSales trae como máximo 10 y pendingCount el total', async () => {
    const { business, first, sell } = await setup();
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 20 }]);
    for (let i = 0; i < 12; i += 1) await sell({});
    const d = await getDashboard(business.id);
    assert.equal(d.pendingSales.length, 10);
    assert.equal(d.pendingCount, 12);
  });

  it('roles: el vendedor lo ve; sin token 401', async () => {
    const { business } = await setup();
    assert.equal((await request(business.seller, 'GET', '/dashboard')).status, 200);
    assert.equal((await request({ token: 'x' }, 'GET', '/dashboard')).status, 401);
  });

  it('aislamiento: cada negocio ve solo lo suyo', async () => {
    const a = await setup();
    const b = await setup();
    await a.sell({ payments: cash('100.00') });
    await a.sell({});
    const mine = (await request(a.business.admin, 'GET', '/dashboard')).body;
    const theirs = (await request(b.business.admin, 'GET', '/dashboard')).body;
    assert.deepEqual([mine.salesToday, mine.pendingCount], [1, 1]);
    assert.deepEqual([theirs.salesToday, theirs.pendingCount, theirs.outOfStockCount], [0, 0, 0]);
    // Lo único que tiene es el alta de su propio producto.
    assert.equal(theirs.recentMovements.length, 1);
    assert.equal(theirs.recentMovements[0].type, 'product_create');
    assert.ok(!mine.recentMovements.some((m) => m.id === theirs.recentMovements[0].id));
  });

  it('cantidad de consultas fija, sin importar cuántas filas haya', async () => {
    const { business, first, sell } = await setup();
    const original = pool.query.bind(pool);
    let count = 0;
    const measure = async () => {
      pool.query = (...args) => {
        count += 1;
        return original(...args);
      };
      count = 0;
      try {
        await getDashboard(business.id);
      } finally {
        pool.query = original;
      }
      return count;
    };
    // Algunas consultas solo se hacen si entre las 6 filas recientes hay de cierto tipo, así que se compara
    // con los mismos tipos de fila: más filas de cada clase no suman consultas.
    const addRows = async (n) => {
      for (let i = 0; i < n; i += 1) {
        await sell({ payments: cash('100.00') });
        await sell({});
        await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1 }]);
      }
    };
    await addRows(3);
    const few = await measure();
    await addRows(6);
    assert.equal(await measure(), few);
    assert.ok(few <= 15, `demasiadas consultas: ${few}`);
  });

  describe('stock bajo', () => {
    const setStock = (business, variant, stock) =>
      pool.query('UPDATE variants SET stock = ? WHERE business_id = ? AND id = ?', [stock, business.id, variant.id]);
    const setThreshold = async (business, lowStockThreshold) => {
      const res = await request(business.admin, 'PUT', '/business-settings', { lowStockThreshold, suggestedMarkup: 0 });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    };
    const read = async (user) => (await request(user, 'GET', '/dashboard')).body;
    const summary = (d) => [d.lowStockCount, d.lowStock.map((item) => item.stock)];

    it('sin fila o con umbral 0 no devuelve nada', async () => {
      const { business, first } = await setup();
      await setStock(business, first, 1);
      assert.deepEqual(summary(await read(business.admin)), [0, []]);
      await setThreshold(business, 0);
      assert.deepEqual(summary(await read(business.admin)), [0, []]);
    });

    it('con umbral 2 entran 1 y 2, no 0 ni 3; el vendedor recibe la lista', async () => {
      const { business, product, first, second } = await setup();
      const other = await createProduct(business);
      const [third, fourth] = other.variants;
      await setStock(business, first, 2);
      await setStock(business, second, 1);
      await setStock(business, third, 0);
      await setStock(business, fourth, 3);
      await setThreshold(business, 2);

      const d = await read(business.seller);
      assert.equal(d.lowStockCount, 2);
      assert.equal(d.outOfStockCount, 1);
      assert.deepEqual(d.lowStock, [
        { variantId: second.id, productId: product.id, productName: 'Remera', label: 'M', stock: 1 },
        { variantId: first.id, productId: product.id, productName: 'Remera', label: 'S', stock: 2 },
      ]);
    });

    it('no cuentan las variantes inactivas ni los productos inactivos', async () => {
      const { business, first, second } = await setup();
      const inactive = await createProduct(business);
      await setStock(business, first, 1);
      await setStock(business, second, 1);
      await setStock(business, inactive.variants[0], 1);
      await pool.query('UPDATE variants SET active = 0 WHERE business_id = ? AND id = ?', [business.id, second.id]);
      await pool.query('UPDATE products SET active = 0 WHERE business_id = ? AND id = ?', [business.id, inactive.id]);
      await setThreshold(business, 2);
      assert.deepEqual(summary(await read(business.admin)), [1, [1]]);
    });

    it('la lista trae las 5 de menor stock y el conteo trae el total', async () => {
      const { business, first, second } = await setup();
      const variants = [first, second];
      for (let i = 0; i < 2; i += 1) variants.push(...(await createProduct(business)).variants);
      for (const [index, stock] of [6, 5, 4, 3, 2, 1].entries()) await setStock(business, variants[index], stock);
      await setThreshold(business, 6);
      assert.deepEqual(summary(await read(business.admin)), [6, [1, 2, 3, 4, 5]]);
    });

    it('cada negocio ve solo lo suyo', async () => {
      const a = await setup();
      const b = await setup();
      await setStock(a.business, a.first, 1);
      await setStock(b.business, b.first, 1);
      await setThreshold(a.business, 2);
      assert.deepEqual(summary(await read(a.business.admin)), [1, [1]]);
      assert.deepEqual(summary(await read(b.business.admin)), [0, []]);
    });
  });
});
