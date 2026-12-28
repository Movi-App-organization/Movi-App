import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  createSale,
  getProduct,
  lastMovementId,
  stockMovement,
  voidMovement,
  restoreMovement,
  request,
} from './helpers.js';

const VARIANT_MESSAGE = 'La variante está dada de baja. Reactivala desde Editar producto.';
const RETURN_MESSAGE =
  'Está dado de baja. Un administrador tiene que reactivarlo antes de registrar la devolución.';
const PAID = { payments: [{ method: 'cash', amount: '100.00' }] };
const PAID_TWO = { payments: [{ method: 'cash', amount: '200.00' }] };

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
const emptyVariant = (business, variantId) =>
  pool.query('UPDATE variants SET stock = 0 WHERE business_id = ? AND id = ?', [business.id, variantId]);

async function offVariant({ business, product }, variantId) {
  await emptyVariant(business, variantId);
  assertOk(await patch(business.admin, product.id, { variants: { update: [{ id: variantId, active: false }] } }));
}
async function offProduct({ business, product }) {
  for (const variant of product.variants) await emptyVariant(business, variant.id);
  assertOk(await patch(business.admin, product.id, { active: false }));
}

const returnSale = (user, saleId, items, extra = {}) =>
  request(user, 'POST', `/sales/${saleId}/returns`, {
    reason: 'Devolución de prueba',
    items,
    resolution: 'refund',
    refundMethod: 'cash',
    ...extra,
  });

async function state(business) {
  const read = async (sql) => (await pool.query(sql, [business.id]))[0];
  return {
    variants: await read('SELECT id, stock, active FROM variants WHERE business_id = ? ORDER BY id'),
    movements: await read('SELECT id, status, details FROM movements WHERE business_id = ? ORDER BY id'),
    sales: await read('SELECT movement_id, paid_amount, payment_status FROM sales WHERE business_id = ? ORDER BY movement_id'),
    payments: await read('SELECT id, voided_at FROM sale_payments WHERE business_id = ? ORDER BY id'),
    purchasePayments: await read('SELECT id, voided_at FROM purchase_payments WHERE business_id = ? ORDER BY id'),
  };
}

async function assertRejected(business, run, code, message, ids) {
  const previous = await state(business);
  const res = await run();
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  if (message) assert.equal(res.body.error.message, message);
  if (ids) {
    assert.deepEqual(
      res.body.error.details.map((d) => (code === 'VARIANT_INACTIVE' ? d.variantId : d.productId)),
      ids,
    );
  }
  assert.deepEqual(await state(business), previous);
  return res.body.error;
}

// Cada caso crea un movimiento que mueve la primera variante y devuelve su id.
const MOVEMENTS = {
  venta: async ({ business, first }) =>
    (await createSale(business, [{ variantId: first.id, quantity: 1 }], PAID)).id,
  compra: async ({ business, first }) => {
    await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1 }]);
    return lastMovementId(business, 'stock_in');
  },
  egreso: async ({ business, first }) => {
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 1 }]);
    return lastMovementId(business, 'stock_out');
  },
  devolución: async ({ business, first }) => {
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], PAID);
    assertOk(await returnSale(business.admin, sale.id, [{ variantId: first.id, quantity: 1, damaged: false }]), 201);
    return lastMovementId(business, 'return');
  },
  'cambio (lo devuelto)': (ctx) => exchange(ctx, ctx.first, ctx.second),
  'cambio (el reemplazo)': (ctx) => exchange(ctx, ctx.second, ctx.first),
};

async function exchange({ business }, returned, replacement) {
  const sale = await createSale(business, [{ variantId: returned.id, quantity: 1 }], PAID);
  assertOk(
    await returnSale(business.admin, sale.id, [{ variantId: returned.id, quantity: 1, damaged: false }], {
      resolution: 'exchange',
      exchange: { items: [{ variantId: replacement.id, quantity: 1 }] },
    }),
    201,
  );
  return lastMovementId(business, 'return');
}

before(startServer);
after(stopServer);

describe('anular y recuperar con una variante dada de baja y el producto activo', () => {
  for (const [name, create] of Object.entries(MOVEMENTS)) {
    it(`${name}: no se anula ni se recupera`, async () => {
      const ctx = await setup();
      const { business, first } = ctx;
      const id = await create(ctx);
      await offVariant(ctx, first.id);
      const error = await assertRejected(
        business, () => voidMovement(business.admin, id), 'VARIANT_INACTIVE', VARIANT_MESSAGE, [first.id],
      );
      assert.equal(error.details[0].name, 'Remera · S');
      assert.equal(error.details[0].productId, ctx.product.id);

      assertOk(await patch(business.admin, ctx.product.id, { variants: { update: [{ id: first.id, active: true, stockAdjustment: 5 }] } }));
      assertOk(await voidMovement(business.admin, id));
      await offVariant(ctx, first.id);
      await assertRejected(
        business, () => restoreMovement(business.admin, id), 'VARIANT_INACTIVE', VARIANT_MESSAGE, [first.id],
      );
    });
  }

  it('venta con varios productos: alcanza con una variante inactiva', async () => {
    const ctx = await setup();
    const { business, first } = ctx;
    const other = await createProduct(business);
    const sale = await createSale(
      business,
      [{ variantId: other.variants[0].id, quantity: 1 }, { variantId: first.id, quantity: 1 }],
      PAID_TWO,
    );
    await offVariant(ctx, first.id);
    await assertRejected(business, () => voidMovement(business.admin, sale.id), 'VARIANT_INACTIVE', VARIANT_MESSAGE, [first.id]);
  });

  it('las ediciones no se frenan: anular la que dio de baja la variante sigue funcionando', async () => {
    const ctx = await setup();
    await offVariant(ctx, ctx.first.id);
    const editId = await lastMovementId(ctx.business, 'product_edit');
    assertOk(await voidMovement(ctx.business.admin, editId));
    assert.equal((await getProduct(ctx.business, ctx.product.id)).variants[0].active, true);
  });

  it('solo un admin llega a la regla, y otro negocio no ve el movimiento', async () => {
    const ctx = await setup();
    const other = await createBusiness();
    const id = await MOVEMENTS.venta(ctx);
    await offVariant(ctx, ctx.first.id);
    assert.equal((await voidMovement(ctx.business.seller, id)).status, 403);
    assert.equal((await voidMovement(other.admin, id)).status, 404);
  });
});

describe('devolución nueva de algo dado de baja', () => {
  const sold = async (ctx, variantIds = [ctx.first.id]) =>
    (await createSale(ctx.business, variantIds.map((variantId) => ({ variantId, quantity: 1 })), variantIds.length === 1 ? PAID : PAID_TWO)).id;
  const item = (variantId, damaged = false) => ({ variantId, quantity: 1, damaged });

  it('variante inactiva: 409 VARIANT_INACTIVE, para admin y vendedor', async () => {
    const ctx = await setup();
    const saleId = await sold(ctx);
    await offVariant(ctx, ctx.first.id);
    for (const user of [ctx.business.admin, ctx.business.seller]) {
      const error = await assertRejected(
        ctx.business, () => returnSale(user, saleId, [item(ctx.first.id)]), 'VARIANT_INACTIVE', RETURN_MESSAGE, [ctx.first.id],
      );
      assert.equal(error.details[0].name, 'Remera · S');
    }
  });

  it('producto inactivo: 409 PRODUCT_INACTIVE, también si otra línea está sana y activa', async () => {
    const ctx = await setup();
    const other = await createProduct(ctx.business);
    const saleId = await sold(ctx, [ctx.first.id, other.variants[0].id]);
    await offProduct(ctx);
    await assertRejected(
      ctx.business,
      () => returnSale(ctx.business.admin, saleId, [item(other.variants[0].id), item(ctx.first.id)]),
      'PRODUCT_INACTIVE', RETURN_MESSAGE, [ctx.product.id],
    );
    // Devolver solo lo que sigue activo sí se puede.
    assertOk(await returnSale(ctx.business.admin, saleId, [item(other.variants[0].id)]), 201);
  });

  it('si todas las unidades dadas de baja están dañadas, se permite y no suma stock', async () => {
    for (const off of [(ctx) => offVariant(ctx, ctx.first.id), offProduct]) {
      const ctx = await setup();
      const saleId = await sold(ctx);
      await off(ctx);
      assertOk(await returnSale(ctx.business.admin, saleId, [item(ctx.first.id, true)]), 201);
      assert.equal((await getProduct(ctx.business, ctx.product.id)).variants[0].stock, 0);
    }
  });

  it('cambio: rechaza si lo devuelto sano vuelve a algo inactivo, y lo permite si está dañado', async () => {
    const ctx = await setup();
    const saleId = await sold(ctx);
    await offVariant(ctx, ctx.first.id);
    const extra = { resolution: 'exchange', exchange: { items: [{ variantId: ctx.second.id, quantity: 1 }] } };
    await assertRejected(
      ctx.business, () => returnSale(ctx.business.admin, saleId, [item(ctx.first.id)], extra), 'VARIANT_INACTIVE', RETURN_MESSAGE,
    );
    assertOk(await returnSale(ctx.business.admin, saleId, [item(ctx.first.id, true)], extra), 201);
  });

  it('otro negocio no puede devolver la venta', async () => {
    const ctx = await setup();
    const other = await createBusiness();
    const saleId = await sold(ctx);
    await offVariant(ctx, ctx.first.id);
    assert.equal((await returnSale(other.admin, saleId, [item(ctx.first.id)])).status, 404);
  });
});

describe('no se suma stock a algo dado de baja', () => {
  const adjust = (ctx, id, stockAdjustment, extra = {}) =>
    patch(ctx.business.admin, ctx.product.id, { variants: { update: [{ id, stockAdjustment, ...extra }] } });

  it('variante inactiva: rechaza sumar y permite si el mismo pedido la reactiva', async () => {
    const ctx = await setup();
    await offVariant(ctx, ctx.first.id);
    await assertRejected(ctx.business, () => adjust(ctx, ctx.first.id, 3), 'VARIANT_INACTIVE', undefined, [ctx.first.id]);
    assertOk(await adjust(ctx, ctx.first.id, 3, { active: true }));
  });

  it('producto inactivo: rechaza sumar y permite si el mismo pedido lo reactiva', async () => {
    const ctx = await setup();
    await offProduct(ctx);
    await assertRejected(ctx.business, () => adjust(ctx, ctx.first.id, 3), 'PRODUCT_INACTIVE', undefined, [ctx.product.id]);
    assertOk(
      await patch(ctx.business.admin, ctx.product.id, { active: true, variants: { update: [{ id: ctx.first.id, stockAdjustment: 3 }] } }),
    );
  });

  it('vendedor y otro negocio no pueden ajustar', async () => {
    const ctx = await setup();
    const other = await createBusiness();
    const body = { variants: { update: [{ id: ctx.first.id, stockAdjustment: 3 }] } };
    assert.equal((await patch(ctx.business.seller, ctx.product.id, body)).status, 403);
    assert.equal((await patch(other.admin, ctx.product.id, body)).status, 404);
  });
});

describe('baja de producto con stock en una variante inactiva', () => {
  it('el aviso nombra la variante inactiva que tiene stock', async () => {
    const ctx = await setup();
    await offVariant(ctx, ctx.first.id);
    await pool.query('UPDATE variants SET stock = 6 WHERE id = ?', [ctx.first.id]);
    await emptyVariant(ctx.business, ctx.second.id);
    const error = await assertRejected(
      ctx.business, () => patch(ctx.business.admin, ctx.product.id, { active: false }), 'STOCK_NOT_ZERO',
    );
    assert.equal(error.message, 'No se puede dar de baja algo que tiene stock. La variante dada de baja Remera · S tiene stock.');
    assert.deepEqual(error.details[0].inactiveVariants, [{ variantId: ctx.first.id, name: 'Remera · S', stock: 6 }]);
  });
});
