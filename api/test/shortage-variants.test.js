import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, startServer, stopServer, createBusiness, createProduct, createSale, request, rawResponse } from './helpers.js';

const cash = (amount) => ({ method: 'cash', amount });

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

const setVariant = (business, variant, fields) =>
  pool.query('UPDATE variants SET ? WHERE business_id = ? AND id = ?', [fields, business.id, variant.id]);

const setThreshold = (business, threshold) =>
  pool.query('INSERT INTO business_settings (business_id, low_stock_threshold) VALUES (?, ?)', [business.id, threshold]);

async function csv(user, path) {
  const res = await rawResponse(user, path);
  assert.equal(res.status, 200, res.text);
  const [headers, ...lines] = res.text.slice(1).trim().split('\r\n').map((line) => line.split(';'));
  return { headers, rows: lines.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i]]))) };
}

describe('variantes en falta y CSV del período', () => {
  before(startServer);
  after(stopServer);

  describe('GET /products?stock=low: shortageVariants', () => {
    // Tres productos con 2, 1 y 1 variantes en falta, uno sin ninguna y una variante dada de baja en 0.
    async function scenario(threshold) {
      const business = await createBusiness();
      const products = [];
      for (let i = 0; i < 4; i += 1) products.push(await createProduct(business));
      const [a, b, c] = products;
      await setVariant(business, a.variants[0], { stock: 2 });
      await setVariant(business, a.variants[1], { stock: 0 });
      await setVariant(business, b.variants[0], { stock: 0 });
      await setVariant(business, b.variants[1], { stock: 0, active: 0 });
      await setVariant(business, c.variants[0], { stock: 1 });
      if (threshold !== undefined) await setThreshold(business, threshold);
      return { business, a, b, c };
    }

    it('trae solo las variantes en falta, con etiqueta y stock, la de menor stock primero', async () => {
      const s = await scenario(2);
      const { items } = await get(s.business.admin, '/products?stock=low');
      const byId = Object.fromEntries(items.map((item) => [item.id, item.shortageVariants]));
      assert.deepEqual(byId[s.a.id], [
        { variantId: s.a.variants[1].id, label: 'M', stock: 0 },
        { variantId: s.a.variants[0].id, label: 'S', stock: 2 },
      ]);
      assert.deepEqual(byId[s.b.id], [{ variantId: s.b.variants[0].id, label: 'S', stock: 0 }]);
      assert.deepEqual(byId[s.c.id], [{ variantId: s.c.variants[0].id, label: 'S', stock: 1 }]);
    });

    for (const [threshold, expected] of [[2, 4], [1, 3], [0, 2], [undefined, 2]]) {
      it(`umbral ${threshold ?? 'sin configurar'}: la suma de todas las páginas es shortageCount`, async () => {
        const s = await scenario(threshold);
        const whole = await get(s.business.admin, '/products?stock=low');
        const { current } = await get(s.business.admin, '/dashboard');
        let sum = 0;
        for (let page = 1; page <= whole.total; page += 1) {
          const list = await get(s.business.admin, `/products?stock=low&limit=1&page=${page}`);
          assert.equal(list.shortageCount, expected);
          sum += list.items[0].shortageVariants.length;
        }
        assert.equal(sum, expected);
        assert.equal(current.stockShortage.total, expected);
      });
    }

    it('sin stock=low no aparece el campo', async () => {
      const s = await scenario(2);
      for (const path of ['/products', '/products?stock=out']) {
        const { items } = await get(s.business.admin, path);
        assert.ok(items.every((item) => !('shortageVariants' in item)), path);
      }
    });
  });

  describe('GET /movements/export: importe_periodo', () => {
    async function scenario() {
      const business = await createBusiness();
      const { variants } = await createProduct(business);
      const [first, second] = variants;
      // Venta de dos ítems (dos filas en el CSV), un pago parcial, una devolución con reintegro y una compra.
      await createSale(business, [{ variantId: first.id, quantity: 1 }, { variantId: second.id, quantity: 1 }], {
        payments: [cash('200.00')],
      });
      await createSale(business, [{ variantId: first.id, quantity: 1 }], { payments: [cash('30.00')] });
      const refunded = await createSale(business, [{ variantId: second.id, quantity: 1 }], { payments: [cash('100.00')] });
      await post(business, `/sales/${refunded.id}/returns`, {
        reason: 'No le gustó',
        items: [{ variantId: second.id, quantity: 1, damaged: false }],
        resolution: 'refund',
        refundMethod: 'cash',
      });
      await post(business, '/movements/stock-in', {
        reason: 'Compra de prueba',
        items: [{ variantId: first.id, quantity: 1, unitCost: '1000' }, { variantId: second.id, quantity: 1, unitCost: '500' }],
        payment: cash('300'),
      });
      return business;
    }

    for (const flag of ['collected', 'purchasePaid']) {
      it(`${flag}: la suma de la columna es periodTotal`, async () => {
        const business = await scenario();
        const list = await get(business.admin, `/movements?${flag}=1`);
        const { headers, rows } = await csv(business.admin, `/movements/export?${flag}=1`);
        assert.equal(headers.at(-1), 'importe_periodo');
        assert.ok(rows.length > list.items.length, 'hay movimientos con varias filas');
        const sum = rows.reduce((total, row) => total + Number(row.importe_periodo || 0), 0);
        assert.equal(sum.toFixed(2), list.periodTotal);
      });
    }

    it('el reintegro sale negativo, como número', async () => {
      const business = await scenario();
      const { rows } = await csv(business.admin, '/movements/export?collected=1');
      assert.ok(rows.some((row) => row.importe_periodo === '-100'));
    });

    it('sin collected ni purchasePaid el CSV no cambia', async () => {
      const business = await scenario();
      const { headers } = await csv(business.admin, '/movements/export');
      assert.ok(!headers.includes('importe_periodo'));
    });
  });
});
