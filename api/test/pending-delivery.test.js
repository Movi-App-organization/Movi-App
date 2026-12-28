import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  createSale,
  editProduct,
  lastMovementId,
  stockMovement,
  voidMovement,
  restoreMovement,
  request,
  saleBody,
} from './helpers.js';

const MESSAGE = 'Este producto está en ventas pendientes de entrega. Entregalas o anulalas antes de darlo de baja.';

function assertOk(res, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body;
}

async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business); // S y M con 10 unidades
  const [first, second] = product.variants;
  return { business, product, first, second };
}

const patch = (user, productId, body) =>
  request(user, 'PATCH', `/products/${productId}`, { reason: 'Cambio de prueba', ...body });
const offProduct = (business, productId) => patch(business.admin, productId, { active: false });
const offVariant = (business, productId, id) =>
  patch(business.admin, productId, { variants: { update: [{ id, active: false }] } });

// La baja exige stock 0: se deja así sin crear movimientos.
const emptyStock = (business, productId) =>
  pool.query('UPDATE variants SET stock = 0 WHERE business_id = ? AND product_id = ?', [business.id, productId]);

const PAID = { payments: [{ method: 'cash', amount: '100.00' }] };
const pendingSale = (business, variantId, extra = {}) =>
  createSale(business, [{ variantId, quantity: 1 }], { delivered: false, ...extra });

async function state(business) {
  const read = async (sql) => (await pool.query(sql, [business.id]))[0];
  return {
    variants: await read('SELECT id, stock, active FROM variants WHERE business_id = ? ORDER BY id'),
    products: await read('SELECT id, active FROM products WHERE business_id = ? ORDER BY id'),
    movements: await read('SELECT id, status FROM movements WHERE business_id = ? ORDER BY id'),
  };
}

async function assertBlocked(business, run, sales) {
  const previous = await state(business);
  const res = await run();
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(res.body.error.code, 'PENDING_DELIVERY', JSON.stringify(res.body));
  assert.equal(res.body.error.message, MESSAGE);
  assert.deepEqual(
    res.body.error.details,
    sales.map((sale) => ({ saleId: sale.id, ref: sale.number, customerName: 'Juana Pérez' })),
  );
  assert.deepEqual(await state(business), previous);
}

before(startServer);
after(stopServer);

describe('no se da de baja algo con entregas pendientes', () => {
  it('venta reservada y venta cobrada sin entregar bloquean producto y variante', async () => {
    const { business, product, first } = await setup();
    const reserved = await pendingSale(business, first.id);
    const paid = await pendingSale(business, first.id, PAID);
    await emptyStock(business, product.id);

    await assertBlocked(business, () => offProduct(business, product.id), [reserved, paid]);
    await assertBlocked(business, () => offVariant(business, product.id, first.id), [reserved, paid]);
  });

  it('una venta entregada sin cobrar no bloquea', async () => {
    const { business, product, first } = await setup();
    await createSale(business, [{ variantId: first.id, quantity: 1 }], { delivered: true });
    await emptyStock(business, product.id);
    assertOk(await offProduct(business, product.id));
  });

  it('una venta anulada no bloquea', async () => {
    const { business, product, first } = await setup();
    const sale = await pendingSale(business, first.id);
    assertOk(await voidMovement(business.admin, sale.id));
    await emptyStock(business, product.id);
    assertOk(await offProduct(business, product.id));
  });

  it('una venta de otro producto no bloquea', async () => {
    const { business, product } = await setup();
    const other = await createProduct(business);
    await pendingSale(business, other.variants[0].id);
    await emptyStock(business, product.id);
    assertOk(await offProduct(business, product.id));
  });

  it('una venta de otra variante no bloquea la variante, pero sí el producto', async () => {
    const { business, product, first, second } = await setup();
    const sale = await pendingSale(business, second.id);
    await emptyStock(business, product.id);
    await assertBlocked(business, () => offProduct(business, product.id), [sale]);
    assertOk(await offVariant(business, product.id, first.id));
  });

  it('no anula la edición que agregó una variante vendida y sin entregar', async () => {
    const { business, product } = await setup();
    const editId = await editProduct(business, product.id, {
      variants: { add: [{ valueIds: [business.valueIds[2]], price: '100', cost: '50' }] },
    });
    const added = (await getProduct(business, product.id)).variants.at(-1);
    await stockMovement(business, 'stock-in', [{ variantId: added.id, quantity: 1 }]);
    const sale = await pendingSale(business, added.id);
    await assertBlocked(business, () => voidMovement(business.admin, editId), [sale]);
  });

  it('no recupera una baja de variante que después quedó en una venta sin entregar', async () => {
    const { business, product, first } = await setup();
    await emptyStock(business, product.id);
    const offId = await editProduct(business, product.id, { variants: { update: [{ id: first.id, active: false }] } });
    assertOk(await voidMovement(business.admin, offId));
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1 }]);
    const sale = await pendingSale(business, first.id);
    await assertBlocked(business, () => restoreMovement(business.admin, offId), [sale]);
  });

  it('cada negocio ve solo sus ventas, y no puede dar de baja productos de otro', async () => {
    const mine = await setup();
    const other = await setup();
    await pendingSale(other.business, other.first.id);
    await emptyStock(mine.business, mine.product.id);
    await emptyStock(other.business, other.product.id);

    assert.equal((await offProduct(mine.business, other.product.id)).status, 404);
    assertOk(await offProduct(mine.business, mine.product.id));
    assert.equal((await getProduct(other.business, other.product.id)).active, true);
  });

  it('baja y venta simultáneas: nunca queda dado de baja con una entrega pendiente', async () => {
    const business = await createBusiness();
    for (let round = 0; round < 20; round += 1) {
      const product = await createProduct(business);
      const [first] = product.variants;
      await emptyStock(business, product.id);
      await pool.query('UPDATE variants SET stock = 1 WHERE id = ?', [first.id]);

      // La mitad de las vueltas la baja ajusta el stock a 0 en el mismo pedido: compite de verdad con la venta.
      const adjust = round % 2 === 0 ? { variants: { update: [{ id: first.id, stockAdjustment: -1 }] } } : {};
      const [sale, baja] = await Promise.all([
        request(business.admin, 'POST', '/sales', saleBody([{ variantId: first.id, quantity: 1 }], { delivered: false })),
        patch(business.admin, product.id, { active: false, ...adjust }),
      ]);
      const current = await getProduct(business, product.id);
      if (baja.status === 200) {
        assert.equal(sale.status, 422, JSON.stringify(sale.body));
        assert.equal(sale.body.error.code, 'VARIANT_INACTIVE');
      } else {
        assert.equal(sale.status, 201, JSON.stringify(sale.body));
        assert.equal(current.active, true);
        assert.ok(['PENDING_DELIVERY', 'STOCK_NOT_ZERO', 'INSUFFICIENT_STOCK'].includes(baja.body.error.code), baja.body.error.code);
      }
    }
  });
});
