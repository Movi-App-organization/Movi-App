// La exportación acepta lo mismo que su listado y devuelve las mismas filas, filtro por filtro.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  request,
  rawResponse,
  createSale,
  saleBody,
  editProduct,
  stockMovement,
  voidMovement,
} from './helpers.js';

// Primera columna pedida de cada fila (las celdas de estas pruebas no llevan ";" ni comillas).
async function exportColumn(user, path, column) {
  const res = await rawResponse(user, path);
  assert.equal(res.status, 200, `${path}: ${res.text}`);
  const [headers, ...rows] = res.text.slice(1).trim().split('\r\n').map((line) => line.split(';'));
  return rows.map((row) => row[headers.indexOf(column)]);
}

const distinct = (list) => [...new Set(list)].sort();

async function list(user, path) {
  const res = await request(user, 'GET', path);
  assert.equal(res.status, 200, `${path}: ${JSON.stringify(res.body)}`);
  return res.body.items;
}

describe('exportar: los filtros del listado', () => {
  before(startServer);
  after(stopServer);

  describe('exportar movimientos: mismos filtros que GET /movements', () => {
    let business;
    let shirt;
    let queries;

    before(async () => {
      business = await createBusiness();
      shirt = await createProduct(business);
      const [small, medium] = shirt.variants;
      const res = await request(business.admin, 'POST', '/products', {
        name: 'Gorra',
        categoryId: business.categoryIds[1],
        variants: [{ price: '90', cost: '40' }],
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));

      // Una venta vieja, una cobrada del vendedor, otra pendiente, una compra anulada, un egreso, una edición y una devolución.
      const old = await createSale(business, [{ variantId: small.id, quantity: 1 }]);
      const cash = { payments: [{ method: 'cash', amount: '200' }] };
      const sold = await request(business.seller, 'POST', '/sales', saleBody([{ variantId: medium.id, quantity: 2 }], cash));
      assert.equal(sold.status, 201, JSON.stringify(sold.body));
      await createSale(business, [{ variantId: medium.id, quantity: 1 }]);
      const purchase = await stockMovement(business, 'stock-in', [{ variantId: small.id, quantity: 1 }]);
      assert.equal((await voidMovement(business.admin, purchase.id)).status, 200);
      await stockMovement(business, 'stock-in', [{ variantId: medium.id, quantity: 1 }]);
      await stockMovement(business, 'stock-out', [{ variantId: small.id, quantity: 1 }]);
      await editProduct(business, shirt.id, { name: 'Remera lisa' });
      const returned = await request(business.admin, 'POST', `/sales/${sold.body.id}/returns`, {
        reason: 'No le quedó',
        items: [{ variantId: medium.id, quantity: 1, damaged: false }],
        resolution: 'refund',
        refundMethod: 'cash',
      });
      assert.equal(returned.status, 201, JSON.stringify(returned.body));

      await pool.query("UPDATE movements SET created_at = '2026-12-25 12:00:00' WHERE business_id = ?", [business.id]);
      await pool.query("UPDATE movements SET created_at = '2020-01-10 12:00:00' WHERE id = ?", [old.id]);

      const range = 'from=2026-12-22&to=2026-12-28';
      queries = [
        // La query del bug, tal cual.
        `status=all&${range}&productId=${shirt.id}`,
        '',
        'status=all',
        'status=active',
        'status=voided',
        ...['product_create', 'product_edit', 'stock_in', 'stock_out', 'sale', 'return', 'product', 'pending', 'purchase_unpaid']
          .flatMap((type) => [`type=${type}`, `status=all&type=${type}&${range}`]),
        `productId=${shirt.id}`,
        `variantId=${small.id}`,
        `userId=${business.seller.id}`,
        'q=gorra',
        'q=juana',
        'from=2026-12-22',
        'to=2020-12-31',
        range,
        `status=all&type=sale&userId=${business.seller.id}&productId=${shirt.id}&q=remera&${range}`,
      ];
    });
    it('cada filtro, solo y combinado, exporta las mismas filas que el listado', async () => {
      const results = new Set();
      for (const query of queries) {
        const listed = (await list(business.admin, `/movements?${query}&limit=100`)).map((m) => m.ref);
        const exported = await exportColumn(business.admin, `/movements/export?${query}`, 'referencia');
        assert.deepEqual(distinct(exported), distinct(listed), query);
        assert.ok(listed.length > 0, `sin datos para comparar: ${query}`);
        results.add(distinct(listed).join());
      }
      // Los filtros discriminan: no todas las consultas devuelven lo mismo.
      assert.ok(results.size > 10, `solo ${results.size} resultados distintos`);
    });

    it('page y limit se ignoran, con cualquier valor', async () => {
      const all = await exportColumn(business.admin, '/movements/export', 'referencia');
      for (const query of ['page=3&limit=1', 'limit=500', 'page=0', 'page=abc&limit=-1']) {
        assert.deepEqual(await exportColumn(business.admin, `/movements/export?${query}`, 'referencia'), all, query);
      }
    });

    it('un filtro inválido se rechaza igual en los dos', async () => {
      for (const query of ['status=x', 'type=x', 'userId=abc', 'productId=0', 'from=2026-02-31', 'from=2026-12-28&to=2026-12-01']) {
        const listed = await request(business.admin, 'GET', `/movements?${query}`);
        const exported = await request(business.admin, 'GET', `/movements/export?${query}`);
        assert.equal(listed.status, 400, query);
        assert.deepEqual([exported.status, exported.body], [listed.status, listed.body], query);
      }
    });
  });

  describe('exportar productos: mismos filtros que GET /products', () => {
    let business;
    let queries;

    before(async () => {
      business = await createBusiness();
      await createProduct(business);
      const ids = [];
      for (const name of ['Gorra', 'Buzo viejo']) {
        const res = await request(business.admin, 'POST', '/products', {
          name,
          categoryId: business.categoryIds[1],
          variants: [{ price: '90', cost: '40' }],
        });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        ids.push(res.body.id);
      }
      await editProduct(business, ids[1], { active: false });

      const category = `categoryId=${business.categoryIds[1]}`;
      queries = [
        '',
        'q=reme',
        category,
        'active=true',
        'active=false',
        'stock=out',
        `active=true&${category}`,
        `active=false&${category}&q=buzo`,
        `active=true&stock=out&${category}&q=gorra`,
      ];
    });
    it('cada filtro, solo y combinado, exporta los mismos productos que el listado', async () => {
      const results = new Set();
      for (const query of queries) {
        const listed = (await list(business.admin, `/products?${query}&limit=100`)).map((p) => p.name);
        const exported = await exportColumn(business.admin, `/products/export?${query}`, 'producto');
        assert.deepEqual(distinct(exported), distinct(listed), query);
        assert.ok(listed.length > 0, `sin datos para comparar: ${query}`);
        results.add(distinct(listed).join());
      }
      assert.ok(results.size >= 4, `solo ${results.size} resultados distintos`);
    });

    it('page y limit se ignoran; un filtro inválido se rechaza igual en los dos', async () => {
      const all = await exportColumn(business.admin, '/products/export', 'codigo');
      for (const query of ['page=3&limit=1', 'limit=500', 'page=0']) {
        assert.deepEqual(await exportColumn(business.admin, `/products/export?${query}`, 'codigo'), all, query);
      }
      for (const query of ['active=si', 'stock=nada', 'categoryId=abc', 'q=']) {
        const listed = await request(business.admin, 'GET', `/products?${query}`);
        const exported = await request(business.admin, 'GET', `/products/export?${query}`);
        assert.equal(listed.status, 400, query);
        assert.deepEqual([exported.status, exported.body], [listed.status, listed.body], query);
      }
    });
  });
});
