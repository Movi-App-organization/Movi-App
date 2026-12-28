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
  editProduct,
  lastMovementId,
  voidMovement,
  request,
  CUSTOMER,
  saleBody,
  createSale,
  getSale,
  forceVoidSale,
} from './helpers.js';

const stocks = (product) => product.variants.map((v) => v.stock);

// Dos variantes de 100.00 con 10 unidades cada una.
async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  return { business, product, first, second };
}

const sell = (user, body) => request(user, 'POST', '/sales', body);

async function countRows(business) {
  const [[row]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM movements WHERE business_id = ? AND type = 'sale') AS movements,
            (SELECT COUNT(*) FROM sales WHERE business_id = ?) AS sales,
            (SELECT COUNT(*) FROM sale_payments WHERE business_id = ?) AS payments`,
    [business.id, business.id, business.id],
  );
  return row;
}

// Verifica el rechazo y que no haya quedado nada escrito.
async function assertRejected(context, body, status, code, expectedStocks = [10, 10]) {
  const res = await sell(context.business.admin, body);
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  assert.deepEqual(await countRows(context.business), { movements: 0, sales: 0, payments: 0 });
  assert.deepEqual(stocks(await getProduct(context.business, context.product.id)), expectedStocks);
  return res.body.error;
}

describe('ventas', () => {
  before(startServer);
  after(stopServer);

  it('venta pagada y entregada: 201 y baja el stock', async () => {
    const { business, product, first } = await setup();

    const sale = await createSale(business, [{ variantId: first.id, quantity: 3 }], {
      payments: [{ method: 'cash', amount: '300.00' }],
    });

    assert.equal(sale.number, `V-${String(sale.id).padStart(4, '0')}`);
    assert.equal(sale.total, '300.00');
    assert.equal(sale.paidAmount, '300.00');
    assert.equal(sale.balance, '0.00');
    assert.equal(sale.paymentStatus, 'paid');
    assert.equal(sale.delivery.status, 'delivered');
    assert.equal(sale.delivery.by.id, business.admin.id);
    assert.ok(sale.delivery.at);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [7, 10]);
  });

  it('descuento por ítem y global, con el total verificado a mano', async () => {
    const business = await createBusiness();
    const created = await request(business.admin, 'POST', '/products', {
      name: 'Buzo',
      categoryId: business.categoryIds[1],
      variants: [
        { valueIds: [business.valueIds[0]], price: '12500.00', cost: '50' },
        { valueIds: [business.valueIds[1]], price: '9999', cost: '50' },
      ],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    await loadStock(business, created.body, [5, 5]);
    const [a, b] = created.body.variants;

    const sale = await createSale(
      business,
      [
        { variantId: a.id, quantity: 2, discount: '1000.00' },
        { variantId: b.id, quantity: 1 },
      ],
      {
        discount: '2000',
        payments: [
          { method: 'cash', amount: '20000' },
          { method: 'debit', amount: 5000 },
        ],
      },
    );

    // 2 × 12500.00 − 1000.00 = 24000.00; 1 × 9999.00 = 9999.00; − 2000.00 global.
    assert.deepEqual(
      sale.items.map((item) => item.lineTotal),
      ['24000.00', '9999.00'],
    );
    assert.equal(sale.subtotal, '33999.00');
    assert.equal(sale.discount, '2000.00');
    assert.equal(sale.total, '31999.00');
    assert.equal(sale.paidAmount, '25000.00');
    assert.equal(sale.balance, '6999.00');
    assert.equal(sale.paymentStatus, 'partial');
    assert.deepEqual(
      sale.payments.map((p) => [p.method, p.amount, p.status]),
      [
        ['cash', '20000.00', 'active'],
        ['debit', '5000.00', 'active'],
      ],
    );
  });

  it('descuento global igual al subtotal: total 0, sin cobros, queda paid', async () => {
    const { business, first } = await setup();

    const sale = await createSale(business, [{ variantId: first.id, quantity: 2 }], { discount: '200.00' });

    assert.equal(sale.total, '0.00');
    assert.equal(sale.paymentStatus, 'paid');
    assert.deepEqual(sale.payments, []);
  });

  it('total 0 con un cobro: 400', async () => {
    const context = await setup();
    await assertRejected(
      context,
      saleBody([{ variantId: context.first.id, quantity: 1 }], {
        discount: '100.00',
        payments: [{ method: 'cash', amount: '1' }],
      }),
      400,
      'PAYMENTS_EXCEED_TOTAL',
    );
  });

  it('sin cobro queda pending; no entregada queda pendiente de entrega', async () => {
    const { business, first } = await setup();

    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { delivered: false });

    assert.equal(sale.paymentStatus, 'pending');
    assert.equal(sale.balance, '100.00');
    assert.deepEqual(sale.delivery, { status: 'pending', at: null, by: null });
  });

  const customerCases = [
    ['sin cliente', {}],
    ['solo con nombre', { customerName: 'Juana' }],
    ['solo con teléfono', { customerPhone: '1155551234' }],
    ['con nombre en blanco', { customerName: '   ', customerPhone: '1155551234' }],
  ];
  for (const [label, customer] of customerCases) {
    it(`${label}: 400 CUSTOMER_DATA_REQUIRED`, async () => {
      const context = await setup();
      const error = await assertRejected(
        context,
        { items: [{ variantId: context.first.id, quantity: 1 }], ...customer },
        400,
        'CUSTOMER_DATA_REQUIRED',
      );
      assert.equal(error.message, 'Cargá el nombre y el teléfono del cliente');
    });
  }

  it('teléfono con letras: 400', async () => {
    const context = await setup();
    await assertRejected(
      context,
      saleBody([{ variantId: context.first.id, quantity: 1 }], { customerPhone: '11-ABCD-1234' }),
      400,
      'VALIDATION_ERROR',
    );
  });

  it('cobros que superan el total: 400', async () => {
    const context = await setup();
    await assertRejected(
      context,
      saleBody([{ variantId: context.first.id, quantity: 1 }], {
        payments: [
          { method: 'cash', amount: '60.00' },
          { method: 'credit', amount: '41' },
        ],
      }),
      400,
      'PAYMENTS_EXCEED_TOTAL',
    );
  });

  it('descuento de línea o global mayor que el subtotal: 400', async () => {
    const context = await setup();
    const { id } = context.first;
    await assertRejected(
      context,
      saleBody([{ variantId: id, quantity: 1, discount: '101' }]),
      400,
      'INVALID_DISCOUNT',
    );
    await assertRejected(
      context,
      saleBody([{ variantId: id, quantity: 1 }], { discount: '101' }),
      400,
      'INVALID_DISCOUNT',
    );
  });

  it('variantId repetido: 400', async () => {
    const context = await setup();
    const item = { variantId: context.first.id, quantity: 1 };
    await assertRejected(context, saleBody([item, item]), 400, 'VALIDATION_ERROR');
  });

  it('sin stock en un ítem: 409 y no se aplica nada', async () => {
    const context = await setup();
    const error = await assertRejected(
      context,
      saleBody(
        [
          { variantId: context.first.id, quantity: 1 },
          { variantId: context.second.id, quantity: 11 },
        ],
        { payments: [{ method: 'cash', amount: '100.00' }] },
      ),
      409,
      'INSUFFICIENT_STOCK',
    );
    assert.deepEqual(error.details, [{ variantId: context.second.id, name: 'Remera · M', available: 10, requested: 11 }]);
  });

  it('variante inactiva: 422', async () => {
    const context = await setup();
    await editProduct(context.business, context.product.id, {
      variants: { update: [{ id: context.first.id, active: false, stockAdjustment: -10 }] },
    });
    await assertRejected(context, saleBody([{ variantId: context.first.id, quantity: 1 }]), 422, 'VARIANT_INACTIVE', [0, 10]);
  });

  it('variante de otro negocio: 422', async () => {
    const context = await setup();
    const other = await setup();
    await assertRejected(context, saleBody([{ variantId: other.first.id, quantity: 1 }]), 422, 'INVALID_REFERENCE');
  });

  it('expectedTotal correcto: 201, con descuento de línea y global', async () => {
    const { business, first, second } = await setup();

    const sale = await createSale(
      business,
      [
        { variantId: first.id, quantity: 3, discount: '50.00' },
        { variantId: second.id, quantity: 1 },
      ],
      { discount: '25', expectedTotal: 325 },
    );

    assert.equal(sale.total, '325.00');
  });

  it('expectedTotal en total 0: 201 y queda pagada', async () => {
    const { business, first } = await setup();

    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], {
      discount: '100',
      expectedTotal: '0',
    });

    assert.equal(sale.total, '0.00');
    assert.equal(sale.paymentStatus, 'paid');
  });

  it('precio cambiado: 409 TOTAL_CHANGED con el total y los precios nuevos, sin guardar nada', async () => {
    const context = await setup();
    const { business, product, first, second } = context;
    // El front armó el pedido con precio 100; mientras tanto la variante pasó a 120.
    await editProduct(business, product.id, {
      variants: { update: [{ id: first.id, price: '120.00' }] },
    });

    const error = await assertRejected(
      context,
      saleBody(
        [
          { variantId: first.id, quantity: 2 },
          { variantId: second.id, quantity: 1 },
        ],
        { expectedTotal: 300, payments: [{ method: 'cash', amount: '300' }] },
      ),
      409,
      'TOTAL_CHANGED',
    );

    assert.equal(error.details.total, '340.00');
    assert.deepEqual(error.details.items, [
      { variantId: first.id, unitPrice: '120.00' },
      { variantId: second.id, unitPrice: '100.00' },
    ]);
  });

  it('TOTAL_CHANGED se controla antes que los cobros', async () => {
    const context = await setup();
    const { first } = context;

    // Cobro de 500 > total real 100: sin expectedTotal sería 400 PAYMENTS_EXCEED_TOTAL.
    await assertRejected(
      context,
      saleBody([{ variantId: first.id, quantity: 1 }], { expectedTotal: 90, payments: [{ method: 'cash', amount: '500' }] }),
      409,
      'TOTAL_CHANGED',
    );
  });

  it('sin expectedTotal la venta se comporta como antes', async () => {
    const { business, first } = await setup();

    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }]);

    assert.equal(sale.total, '100.00');
  });

  it('expectedTotal con centavos o negativo: 400', async () => {
    const context = await setup();
    const { first } = context;
    const items = [{ variantId: first.id, quantity: 1 }];

    await assertRejected(context, saleBody(items, { expectedTotal: '100.50' }), 400, 'VALIDATION_ERROR');
    await assertRejected(context, saleBody(items, { expectedTotal: -5 }), 400, 'VALIDATION_ERROR');
  });

  it('un seller también recibe TOTAL_CHANGED y sin token es 401', async () => {
    const { business, first } = await setup();

    const res = await sell(business.seller, saleBody([{ variantId: first.id, quantity: 1 }], { expectedTotal: 1 }));
    const anonymous = await request({ token: 'x' }, 'POST', '/sales', saleBody([{ variantId: first.id, quantity: 1 }]));

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'TOTAL_CHANGED');
    assert.equal(anonymous.status, 401);
  });

  it('expectedTotal con una variante de otro negocio: 422 y el stock del otro no cambia', async () => {
    const { business } = await setup();
    const other = await setup();

    const res = await sell(
      business.admin,
      saleBody([{ variantId: other.first.id, quantity: 1 }], { expectedTotal: 100 }),
    );

    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, 'INVALID_REFERENCE');
    assert.deepEqual(stocks(await getProduct(other.business, other.product.id)), [10, 10]);
  });

  it('un seller puede vender', async () => {
    const { business, first } = await setup();

    const res = await sell(business.seller, saleBody([{ variantId: first.id, quantity: 1 }]));

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.user.id, business.seller.id);
  });

  it('entrega una venta pendiente sin mover stock; entregarla de nuevo da 409', async () => {
    const { business, product, first } = await setup();
    const sale = await createSale(business, [{ variantId: first.id, quantity: 2 }], { delivered: false });

    const res = await request(business.seller, 'POST', `/sales/${sale.id}/deliver`);

    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.delivery.status, 'delivered');
    assert.equal(res.body.delivery.by.id, business.seller.id);
    assert.deepEqual(stocks(await getProduct(business, product.id)), [8, 10]);

    const again = await request(business.admin, 'POST', `/sales/${sale.id}/deliver`);
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'ALREADY_DELIVERED');
  });

  it('dos entregas simultáneas: una 200 y la otra 409', async () => {
    const { business, first } = await setup();
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { delivered: false });

    const results = await Promise.all(
      [business.admin, business.seller].map((user) => request(user, 'POST', `/sales/${sale.id}/deliver`)),
    );

    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(results.find((r) => r.status === 409).body.error.code, 'ALREADY_DELIVERED');
  });

  it('no entrega una venta anulada', async () => {
    const { business, first } = await setup();
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { delivered: false });
    await forceVoidSale(business, sale.id);

    const res = await request(business.admin, 'POST', `/sales/${sale.id}/deliver`);

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'SALE_VOIDED');
  });

  it('dos ventas simultáneas por el último stock: una 201 y la otra 409', async () => {
    const { business, product, first } = await setup();
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 9 }]);
    const body = saleBody([{ variantId: first.id, quantity: 1 }]);

    const results = await Promise.all([sell(business.admin, body), sell(business.seller, body)]);

    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results.map((r) => r.body)));
    assert.equal(results.find((r) => r.status === 409).body.error.code, 'INSUFFICIENT_STOCK');
    assert.deepEqual(stocks(await getProduct(business, product.id)), [0, 10]);
    assert.equal((await countRows(business)).sales, 1);
  });

  it('lista con filtros y busca por nombre, teléfono y número', async () => {
    const { business, first, second } = await setup();
    const paid = await createSale(business, [{ variantId: first.id, quantity: 1 }], {
      payments: [{ method: 'transfer', amount: '100.00' }],
    });
    const pending = await createSale(
      business,
      [
        { variantId: first.id, quantity: 1 },
        { variantId: second.id, quantity: 2 },
      ],
      { delivered: false, customerName: 'Carlos Gómez', customerPhone: '0341 444-9999' },
    );
    const voided = await createSale(business, [{ variantId: second.id, quantity: 1 }]);
    await forceVoidSale(business, voided.id);

    const list = async (query) => {
      const res = await request(business.seller, 'GET', `/sales?${new URLSearchParams(query)}`);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.total, res.body.items.length);
      return res.body.items.map((item) => item.id);
    };
    // Hoy en la zona del negocio (-03:00).
    const day = (offset) => new Date(Date.now() - 3 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);

    assert.deepEqual(await list({}), [pending.id, paid.id]);
    assert.deepEqual(await list({ status: 'voided' }), [voided.id]);
    assert.deepEqual(await list({ paymentStatus: 'paid' }), [paid.id]);
    assert.deepEqual(await list({ deliveryStatus: 'pending' }), [pending.id]);
    assert.deepEqual(await list({ from: day(0), to: day(0) }), [pending.id, paid.id]);
    assert.deepEqual(await list({ to: day(-1) }), []);
    assert.deepEqual(await list({ q: 'carlos' }), [pending.id]);
    assert.deepEqual(await list({ q: '444-9999' }), [pending.id]);
    assert.deepEqual(await list({ q: paid.number }), [paid.id]);
    assert.deepEqual(await list({ q: String(paid.id) }), [paid.id]);
    // Los comodines de LIKE se buscan como texto.
    assert.deepEqual(await list({ q: '%' }), []);
    assert.deepEqual(await list({ q: '_' }), []);

    const res = await request(business.admin, 'GET', '/sales?limit=1');
    assert.equal(res.body.total, 2);
    assert.deepEqual(res.body.items[0], {
      id: pending.id,
      number: pending.number,
      createdAt: pending.createdAt,
      user: { id: business.admin.id, name: 'admin' },
      customerName: 'Carlos Gómez',
      itemsCount: 2,
      units: 3,
      total: '300.00',
      paidAmount: '0.00',
      balance: '300.00',
      paymentStatus: 'pending',
      deliveryStatus: 'pending',
      isBackorder: false,
      status: 'active',
    });
  });

  it('devuelve el detalle completo', async () => {
    const { business, first } = await setup();
    const created = await createSale(business, [{ variantId: first.id, quantity: 2, discount: '10.00' }], {
      notes: 'Retira el viernes',
      payments: [{ method: 'credit', amount: '50.00' }],
    });

    const sale = await getSale(business, created.id);

    assert.deepEqual(sale, created);
    assert.equal(sale.status, 'active');
    assert.equal(sale.customerName, CUSTOMER.customerName);
    assert.equal(sale.customerPhone, CUSTOMER.customerPhone);
    assert.equal(sale.notes, 'Retira el viernes');
    assert.deepEqual(sale.items, [
      {
        variantId: first.id,
        code: first.code,
        productName: 'Remera',
        values: [{ attributeId: first.values[0].attributeId, value: 'S' }],
        quantity: 2,
        unitPrice: '100.00',
        discount: '10.00',
        lineTotal: '190.00',
        returnedQuantity: 0,
        id: sale.items[0].id,
        isBackorder: false,
        isDelivered: true,
        deliveredAt: sale.items[0].deliveredAt,
      },
    ]);
    assert.ok(sale.items[0].id > 0);
    assert.ok(sale.items[0].deliveredAt);
    assert.deepEqual(sale.returns, []);
    assert.equal(sale.payments[0].user.id, business.admin.id);
    assert.ok(sale.payments[0].createdAt);
  });

  it('una venta de otro negocio responde 404', async () => {
    const { business, first } = await setup();
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { delivered: false });
    const other = await createBusiness();

    const detail = await request(other.admin, 'GET', `/sales/${sale.id}`);
    const deliver = await request(other.admin, 'POST', `/sales/${sale.id}/deliver`);

    assert.equal(detail.status, 404);
    assert.equal(deliver.status, 404);
  });

  it('una venta cuenta para PRODUCT_IN_USE', async () => {
    const { business, first } = await setup();
    const creationId = await lastMovementId(business, 'product_create');
    await createSale(business, [{ variantId: first.id, quantity: 1 }]);

    const voidCreation = await voidMovement(business.admin, creationId);

    assert.equal(voidCreation.body.error.code, 'PRODUCT_IN_USE');
  });
});
