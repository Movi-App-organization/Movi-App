import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  loadStock,
  getProduct,
  stockMovement,
  voidMovement,
  restoreMovement,
  request,
  saleBody,
  createSale,
  getSale,
} from './helpers.js';

// Dos variantes (S y M). `quantities` es el stock de cada una.
async function setup(quantities = [10, 10]) {
  const business = await createBusiness();
  const product = await loadStock(business, await createProduct(business), quantities);
  const [first, second] = product.variants;
  return { business, product, first, second };
}

const stocks = async ({ business, product }) => (await getProduct(business, product.id)).variants.map((v) => v.stock);
const line = (variant, quantity = 1) => ({ variantId: variant.id, quantity });
const backorder = (variant, quantity = 1) => ({ ...line(variant, quantity), isBackorder: true });
const sell = (business, items, extra) => request(business.admin, 'POST', '/sales', saleBody(items, extra));
const deliver = (business, saleId, itemIds) =>
  request(business.admin, 'POST', `/sales/${saleId}/deliver`, itemIds ? { itemIds } : undefined);
const patch = (business, productId, body) =>
  request(business.admin, 'PATCH', `/products/${productId}`, { reason: 'Cambio de prueba', ...body });
const offVariant = (business, productId, id) =>
  patch(business, productId, { variants: { update: [{ id, active: false }] } });
const flags = (sale) => sale.items.map((item) => [item.isBackorder, item.isDelivered]);
const paid = (amount) => ({ payments: [{ method: 'cash', amount }] });

function assertOk(res, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body;
}

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  return res.body.error;
}

describe('venta por encargo', () => {
  before(startServer);
  after(stopServer);

  describe('vender', () => {
    it('1 normal + 2 por encargo: descuenta 1 y queda partial', async () => {
      const context = await setup();
      const { business, first } = context;

      const sale = await createSale(business, [line(first), backorder(first, 2)]);

      assert.equal(sale.delivery.status, 'partial');
      assert.equal(sale.delivery.at, null);
      assert.equal(sale.delivery.by, null);
      assert.deepEqual(flags(sale), [
        [false, true],
        [true, false],
      ]);
      assert.deepEqual(await stocks(context), [9, 10]);
    });

    it('todo por encargo con delivered: true queda pending', async () => {
      const context = await setup();

      const sale = await createSale(context.business, [backorder(context.first, 2)], { delivered: true });

      assert.equal(sale.delivery.status, 'pending');
      assert.deepEqual(flags(sale), [[true, false]]);
      assert.deepEqual(await stocks(context), [10, 10]);
    });

    it('normal + encargo con delivered: false: pending, y la normal descuenta', async () => {
      const context = await setup();
      const { business, first, second } = context;

      const sale = await createSale(business, [line(first), backorder(second)], { delivered: false });

      assert.equal(sale.delivery.status, 'pending');
      assert.deepEqual(flags(sale), [
        [false, false],
        [true, false],
      ]);
      assert.deepEqual(await stocks(context), [9, 10]);
    });

    it('dos filas por encargo de la misma variante: 400', async () => {
      const { business, first } = await setup();

      assertError(await sell(business, [backorder(first), backorder(first)]), 400, 'VALIDATION_ERROR');
    });

    it('lo encargado no se vende a otro, pero se puede encargar', async () => {
      const context = await setup([2, 10]);
      const { business, first } = context;
      await createSale(business, [backorder(first, 2)]);

      const error = assertError(await sell(business, [line(first)]), 409, 'INSUFFICIENT_STOCK');

      assert.equal(error.details[0].available, 0);
      assertOk(await sell(business, [backorder(first)]), 201);
      assert.deepEqual(await stocks(context), [2, 10]);
    });

    it('un encargo anulado o de otro negocio no reserva', async () => {
      const { business, first } = await setup([1, 10]);
      const other = await setup([1, 10]);
      await createSale(other.business, [backorder(other.first)]);
      const voided = await createSale(business, [backorder(first)]);
      assertOk(await voidMovement(business.admin, voided.id));

      assertOk(await sell(business, [line(first)]), 201);
    });

    it('el egreso puede usar lo encargado', async () => {
      const context = await setup();
      await createSale(context.business, [backorder(context.first, 10)]);

      await stockMovement(context.business, 'stock-out', [line(context.first, 10)]);

      assert.deepEqual(await stocks(context), [0, 10]);
    });

    it('dos ventas simultáneas por la última unidad libre: una 201 y la otra 409', async () => {
      const context = await setup([3, 10]);
      const { business, first } = context;
      await createSale(business, [backorder(first, 2)]);

      const results = await Promise.all([sell(business, [line(first)]), sell(business, [line(first)])]);

      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results.map((r) => r.body)));
      assert.equal(results.find((r) => r.status === 409).body.error.code, 'INSUFFICIENT_STOCK');
      assert.deepEqual(await stocks(context), [2, 10]);
    });
  });

  describe('entregar', () => {
    it('sin stock: 409 y no guarda nada; con la compra cargada entrega', async () => {
      const context = await setup([0, 10]);
      const { business, first } = context;
      const sale = await createSale(business, [backorder(first, 2)]);

      assertError(await deliver(business, sale.id), 409, 'INSUFFICIENT_STOCK');
      assert.deepEqual(await getSale(business, sale.id), sale);
      assert.deepEqual(await stocks(context), [0, 10]);

      await stockMovement(business, 'stock-in', [line(first, 3)]);
      const delivered = assertOk(await deliver(business, sale.id));

      assert.equal(delivered.delivery.status, 'delivered');
      assert.equal(delivered.delivery.by.id, business.admin.id);
      assert.ok(delivered.delivery.at);
      assert.ok(delivered.items[0].deliveredAt);
      assert.deepEqual(await stocks(context), [1, 10]);
    });

    it('un producto sí y otro no: partial', async () => {
      const context = await setup();
      const { business, first, second } = context;
      const sale = await createSale(business, [backorder(first), backorder(second)]);

      const result = assertOk(await deliver(business, sale.id, [sale.items[1].id]));

      assert.equal(result.delivery.status, 'partial');
      assert.deepEqual(flags(result), [
        [true, false],
        [true, true],
      ]);
      assert.deepEqual(await stocks(context), [10, 9]);
      assertError(await deliver(business, sale.id, [sale.items[1].id]), 409, 'ALREADY_DELIVERED');
    });

    it('una fila normal pendiente no descuenta dos veces', async () => {
      const context = await setup();
      const sale = await createSale(context.business, [line(context.first, 3)], { delivered: false });

      const result = assertOk(await deliver(context.business, sale.id));

      assert.equal(result.delivery.status, 'delivered');
      assert.deepEqual(await stocks(context), [7, 10]);
    });

    it('dos clientes y una unidad: se la lleva la primera que se marca', async () => {
      const context = await setup([1, 10]);
      const { business, first } = context;
      const older = await createSale(business, [backorder(first)]);
      const newer = await createSale(business, [backorder(first)]);

      assertOk(await deliver(business, newer.id));
      assertError(await deliver(business, older.id), 409, 'INSUFFICIENT_STOCK');

      assert.deepEqual(await stocks(context), [0, 10]);
    });

    it('dos entregas simultáneas: descuenta una sola vez', async () => {
      const context = await setup();
      const sale = await createSale(context.business, [backorder(context.first, 2)]);

      const results = await Promise.all([deliver(context.business, sale.id), deliver(context.business, sale.id)]);

      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], JSON.stringify(results.map((r) => r.body)));
      assert.deepEqual(await stocks(context), [8, 10]);
    });

    it('ítem de otra venta (400), itemIds vacío (400) y otro negocio (404)', async () => {
      const { business, first } = await setup();
      const { business: other } = await setup();
      const sale = await createSale(business, [backorder(first)]);
      const another = await createSale(business, [backorder(first)]);

      assertError(await deliver(business, sale.id, [another.items[0].id]), 400, 'ITEM_NOT_IN_SALE');
      assertError(await deliver(business, sale.id, []), 400, 'VALIDATION_ERROR');
      assertError(await deliver(other, sale.id), 404, 'NOT_FOUND');
    });
  });

  describe('anular y recuperar', () => {
    it('un encargo sin entregar no vuelve al stock, y la papelera muestra solo la fila normal', async () => {
      const context = await setup();
      const { business, first, second } = context;
      const sale = await createSale(business, [line(first), backorder(second, 2)]);

      assertOk(await voidMovement(business.admin, sale.id));

      assert.deepEqual(await stocks(context), [10, 10]);
      const trash = assertOk(await request(business.admin, 'GET', '/movements/trash'));
      assert.deepEqual(
        trash.items.find((item) => item.id === sale.id).stockDelta.map((d) => [d.variantId, d.delta]),
        [[first.id, -1]],
      );
      assertOk(await restoreMovement(business.admin, sale.id));
      assert.deepEqual(await stocks(context), [9, 10]);
    });

    it('un encargo entregado sí vuelve', async () => {
      const context = await setup();
      const { business, first } = context;
      const sale = await createSale(business, [backorder(first, 2)]);
      assertOk(await deliver(business, sale.id));

      assertOk(await voidMovement(business.admin, sale.id));

      assert.deepEqual(await stocks(context), [10, 10]);
    });

    it('no se recupera con la variante dada de baja', async () => {
      const { business, product, first } = await setup([0, 10]);
      const sale = await createSale(business, [backorder(first)]);
      assertOk(await voidMovement(business.admin, sale.id));
      assertOk(await offVariant(business, product.id, first.id));

      assertError(await restoreMovement(business.admin, sale.id), 409, 'VARIANT_INACTIVE');
    });

    it('la baja la frena lo pendiente, no lo entregado', async () => {
      const { business, product, first, second } = await setup([1, 0]);
      await createSale(business, [line(first), backorder(second)]);

      assertOk(await offVariant(business, product.id, first.id));
      assertError(await offVariant(business, product.id, second.id), 409, 'PENDING_DELIVERY');
    });

    it('una venta partial no admite devoluciones', async () => {
      const { business, first, second } = await setup();
      const sale = await createSale(business, [line(first), backorder(second)], paid('200.00'));

      const res = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
        reason: 'No le quedó',
        items: [{ variantId: first.id, quantity: 1, damaged: false }],
        resolution: 'refund',
        refundMethod: 'cash',
      });

      assertError(res, 409, 'SALE_NOT_SETTLED');
      const [[{ returns }]] = await pool.query(
        "SELECT COUNT(*) AS returns FROM movements WHERE business_id = ? AND type = 'return'",
        [business.id],
      );
      assert.equal(Number(returns), 0);
    });
  });
});
