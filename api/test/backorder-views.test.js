import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  loadStock,
  voidMovement,
  request,
  createSale,
} from './helpers.js';

// Dos variantes (S y M). `quantities` es el stock de cada una.
async function setup(quantities = [10, 10]) {
  const business = await createBusiness();
  const product = await loadStock(business, await createProduct(business), quantities);
  const [first, second] = product.variants;
  return { business, product, first, second };
}

const line = (variant, quantity = 1) => ({ variantId: variant.id, quantity });
const backorder = (variant, quantity = 1) => ({ ...line(variant, quantity), isBackorder: true });

async function get(user, path) {
  const res = await request(user, 'GET', path);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

async function deliver(user, saleId, itemIds) {
  const res = await request(user, 'POST', `/sales/${saleId}/deliver`, itemIds ? { itemIds } : undefined);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

const deliveredEvents = async (business, saleId) =>
  (await get(business.admin, `/movements/${saleId}`)).events.filter((event) => event.kind === 'delivered');

describe('venta por encargo: lo que se muestra', () => {
  before(startServer);
  after(stopServer);

  it('buscador y by-code: stock, reserved y available al encargar, anular y entregar', async () => {
    const { business, first } = await setup([3, 10]);
    const read = async () => {
      const found = (await get(business.seller, '/variants?q=remera')).find((v) => v.variantId === first.id);
      const { variant } = await get(business.seller, `/variants/by-code/${first.code}`);
      const pick = ({ stock, reserved, available }) => [stock, reserved, available];
      assert.deepEqual(pick(variant), pick(found));
      return pick(found);
    };

    assert.deepEqual(await read(), [3, 0, 3]);

    const voided = await createSale(business, [backorder(first, 5)]);
    assert.deepEqual(await read(), [3, 5, 0]);
    assert.equal((await voidMovement(business.admin, voided.id)).status, 200);
    assert.deepEqual(await read(), [3, 0, 3]);

    const sale = await createSale(business, [backorder(first, 2)]);
    assert.deepEqual(await read(), [3, 2, 1]);
    await deliver(business.admin, sale.id);
    assert.deepEqual(await read(), [1, 0, 1]);
  });

  it('Inicio, historial y ventas: parcial, por encargo, sin entregar y pendiente común', async () => {
    const { business, first, second } = await setup();
    const partial = await createSale(business, [line(first), backorder(second, 2)]);
    const allBackorder = await createSale(business, [backorder(second)]);
    const mixed = await createSale(business, [line(first), backorder(first, 2)], { delivered: false });
    const common = await createSale(business, [line(first)], { delivered: false });

    const expected = [
      [partial.id, 'partial', false, [{ name: 'Remera · M', quantity: 2 }]],
      [allBackorder.id, 'pending', true, [{ name: 'Remera · M', quantity: 1 }]],
      [mixed.id, 'pending', false, [{ name: 'Remera · S', quantity: 3 }]],
      [common.id, 'pending', false, []],
    ];

    const { pendingSales, recentMovements } = await get(business.admin, '/dashboard');
    const history = (await get(business.admin, '/movements?type=sale')).items;
    const sales = (await get(business.admin, '/sales')).items;

    for (const [id, status, isBackorder, pendingItems] of expected) {
      for (const list of [pendingSales, recentMovements, history]) {
        const row = list.find((r) => r.id === id);
        assert.deepEqual([row.deliveryStatus, row.isBackorder, row.pendingItems], [status, isBackorder, pendingItems]);
      }
      const row = sales.find((r) => r.id === id);
      assert.deepEqual([row.deliveryStatus, row.isBackorder], [status, isBackorder]);
    }

    const onlyPartial = await get(business.admin, '/sales?deliveryStatus=partial');
    assert.deepEqual(onlyPartial.items.map((r) => r.id), [partial.id]);

    // Anulada: no queda nada pendiente.
    assert.equal((await voidMovement(business.admin, allBackorder.id)).status, 200);
    const trashed = (await get(business.admin, '/movements/trash')).items.find((r) => r.id === allBackorder.id);
    assert.deepEqual([trashed.isBackorder, trashed.pendingItems], [false, []]);
  });

  it('detalle: stock por producto y un evento por cada entrega, con su usuario', async () => {
    const { business, first, second } = await setup([4, 7]);
    const sale = await createSale(business, [backorder(first), backorder(second, 2)]);

    const pending = await get(business.admin, `/movements/${sale.id}`);
    assert.deepEqual(pending.sale.items.map((item) => item.stock), [4, 7]);
    assert.deepEqual(await deliveredEvents(business, sale.id), []);

    await deliver(business.admin, sale.id, [sale.items[0].id]);
    const [only, ...rest] = await deliveredEvents(business, sale.id);
    assert.equal(rest.length, 0);
    assert.equal(only.user.id, business.admin.id);
    assert.deepEqual(only.data.items, [{ name: 'Remera', values: sale.items[0].values, quantity: 1 }]);

    await deliver(business.seller, sale.id);
    const events = await deliveredEvents(business, sale.id);
    assert.deepEqual(
      events.map((e) => [e.user.id, e.data.items.map((i) => i.quantity)]).sort((a, b) => a[1][0] - b[1][0]),
      [
        [business.admin.id, [1]],
        [business.seller.id, [2]],
      ],
    );
    const done = await get(business.admin, `/movements/${sale.id}`);
    assert.deepEqual(done.sale.items.map((item) => item.stock), [3, 5]);
  });

  it('venta entregada de una vez: un solo evento con data vacía', async () => {
    const { business, first, second } = await setup();
    const sale = await createSale(business, [line(first), line(second)]);

    const events = await deliveredEvents(business, sale.id);

    assert.equal(events.length, 1);
    assert.equal(events[0].user.id, business.admin.id);
    assert.deepEqual(events[0].data, {});
  });

  it('historial del producto: el encargo resta recién al entregarse', async () => {
    const { business, product, first } = await setup();
    const sale = await createSale(business, [line(first), backorder(first, 2)]);
    const units = async () =>
      (await get(business.admin, `/products/${product.id}`)).history.find((m) => m.id === sale.id).units;

    assert.equal(await units(), -1);
    await deliver(business.admin, sale.id);
    assert.equal(await units(), -3);
  });
});
