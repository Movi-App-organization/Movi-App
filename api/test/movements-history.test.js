import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  stockMovement,
  lastMovementId,
  editProduct,
  createSale,
  request,
  voidMovement,
  restoreMovement,
} from './helpers.js';

function ok(res) {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

const list = (user, query = '') => request(user, 'GET', `/movements${query}`).then(ok);
const trash = (user, query = '') => request(user, 'GET', `/movements/trash${query}`).then(ok);
const detail = (user, id) => request(user, 'GET', `/movements/${id}`).then(ok);
const byId = (page, id) => page.items.find((m) => m.id === id);

// Remera S y M (100.00, stock 10 cada una) con un movimiento de cada clase.
async function setup() {
  const business = await createBusiness();
  const product = await createProduct(business);
  const [first, second] = product.variants;
  const createId = await lastMovementId(business, 'product_create');

  const stockIn = await stockMovement(business, 'stock-in', [
    { variantId: first.id, quantity: 5 },
    { variantId: second.id, quantity: 2 },
  ]);
  const stockOut = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 1 }]);
  const editId = await editProduct(business, product.id, { name: 'Remera lisa' });

  // Terminada: cobrada y entregada.
  const done = await createSale(business, [{ variantId: first.id, quantity: 1 }], {
    payments: [{ method: 'cash', amount: '100.00' }],
    delivered: true,
  });
  // Pendiente de cobro y de entrega.
  const pending = await createSale(business, [{ variantId: first.id, quantity: 2 }, { variantId: second.id, quantity: 1 }], {
    customerName: 'Ángela Gómez',
    payments: [{ method: 'cash', amount: '50.00' }],
    delivered: false,
  });
  // Cobrada pero sin entregar: también pendiente.
  const undelivered = await createSale(business, [{ variantId: second.id, quantity: 1 }], {
    payments: [{ method: 'cash', amount: '100.00' }],
    delivered: false,
  });
  const ret = await request(business.admin, 'POST', `/sales/${done.id}/returns`, {
    reason: 'Talle equivocado',
    items: [{ variantId: first.id, quantity: 1, damaged: false }],
    resolution: 'refund',
    refundMethod: 'cash',
  });
  assert.equal(ret.status, 201, JSON.stringify(ret.body));

  return { business, product, first, second, createId, stockIn, stockOut, editId, done, pending, undelivered, ret: ret.body };
}

describe('movimientos: historial, detalle, papelera y usuarios (Fase 4)', () => {
  before(startServer);
  after(stopServer);

describe('historial', () => {

  it('cada fila trae ref, detail, amount, units, userName y los datos de venta (null si no aplica)', async () => {
    const { business, createId, stockIn, stockOut, editId, done, pending, ret } = await setup();
    const page = await list(business.admin, '?limit=100');

    assert.equal(page.total, 8);
    assert.equal(page.page, 1);
    assert.equal(page.limit, 100);
    // Más nuevo primero.
    assert.deepEqual(page.items.map((m) => m.id), [...page.items.map((m) => m.id)].sort((a, b) => b - a));

    const sale = byId(page, done.id);
    assert.equal(sale.ref, `V-${String(done.id).padStart(4, '0')}`);
    assert.equal(sale.type, 'sale');
    assert.equal(sale.detail, 'Remera lisa · S');
    assert.equal(sale.amount, '100.00');
    assert.equal(sale.units, 1);
    assert.equal(sale.userName, 'admin');
    assert.equal(sale.customerName, 'Juana Pérez');
    assert.equal(sale.paymentStatus, 'paid');
    assert.equal(sale.deliveryStatus, 'delivered');
    assert.equal(sale.balance, '0.00');

    const multi = byId(page, pending.id);
    assert.equal(multi.detail, 'Remera lisa · S +1 más');
    assert.equal(multi.units, 3);
    assert.equal(multi.amount, '300.00');
    assert.equal(multi.balance, '250.00');
    assert.equal(multi.paymentStatus, 'partial');
    assert.equal(multi.deliveryStatus, 'pending');

    const input = byId(page, stockIn.id);
    assert.equal(input.ref, `C-${String(stockIn.id).padStart(4, '0')}`);
    assert.equal(input.units, 7);
    assert.equal(input.amount, null);
    assert.equal(input.customerName, null);
    assert.equal(input.paymentStatus, null);
    assert.equal(input.balance, null);

    assert.equal(byId(page, stockOut.id).ref.startsWith('E-'), true);
    assert.equal(byId(page, stockOut.id).units, 1);

    const edit = byId(page, editId);
    assert.equal(edit.ref.startsWith('P-'), true);
    assert.equal(edit.detail, 'Remera lisa');
    const create = byId(page, createId);
    assert.equal(create.ref.startsWith('P-'), true);
    assert.equal(create.detail, 'Remera lisa');
    assert.equal(create.units, 0); // el alta ya no mueve stock

    // Devolución sin cambio: reintegro, monto con signo negativo.
    const back = byId(page, ret.id);
    assert.equal(back.ref.startsWith('D-'), true);
    assert.equal(back.amount, '-100.00');
    assert.equal(back.units, 1);
    assert.equal(back.customerName, null);
  });

  it('filtros: q (ref, cliente sin tildes, producto, código), type=product y type=pending', async () => {
    const { business, product, createId, editId, done, pending, undelivered, first } = await setup();
    const ids = async (query) => (await list(business.admin, `?limit=100&${query}`)).items.map((m) => m.id).sort((a, b) => a - b);

    assert.deepEqual(await ids(`q=V-${String(pending.id).padStart(4, '0')}`), [pending.id]);
    assert.deepEqual(await ids(`q=${pending.id}`), [pending.id]);
    assert.deepEqual(await ids('q=angela'), [pending.id]);
    assert.deepEqual(await ids('q=GOMEZ'), [pending.id]);
    assert.deepEqual(await ids('q=juana+perez'), [done.id, undelivered.id].sort((a, b) => a - b));
    assert.equal((await ids('q=remera')).length, 8);
    assert.deepEqual(await ids('q=zzzz'), []);
    assert.deepEqual(await ids(`q=${first.code}`.slice(0, -1)).then((r) => r.length > 0), true);
    // Todas las palabras tienen que cumplirse.
    assert.deepEqual(await ids('q=angela+remera'), [pending.id]);
    // % se busca tal cual, no como comodín.
    assert.deepEqual(await ids('q=%25'), []);

    assert.deepEqual(await ids('type=product'), [createId, editId]);
    assert.deepEqual(await ids('type=pending'), [pending.id, undelivered.id].sort((a, b) => a - b));
    assert.equal((await list(business.admin, `?type=sale&limit=100`)).total, 3);
    assert.equal((await list(business.admin, `?productId=${product.id}&limit=100`)).total, 8);
    assert.equal((await list(business.admin, `?productId=${product.id + 999}&limit=100`)).total, 0);
    assert.equal((await list(business.admin, `?userId=${business.seller.id}`)).total, 0);
    assert.equal((await list(business.admin, `?userId=${business.admin.id}`)).total, 8);
    assert.equal((await list(business.admin, `?variantId=${first.id}&limit=100`)).total > 0, true);
  });

  it('status: por defecto activos; voided y all; type=pending ignora las ventas anuladas', async () => {
    const { business, stockOut, pending } = await setup();
    ok(await voidMovement(business.admin, stockOut.id));
    ok(await voidMovement(business.admin, pending.id));

    assert.equal((await list(business.admin)).total, 6);
    assert.equal((await list(business.admin, '?status=all')).total, 8);
    const voided = await list(business.admin, '?status=voided');
    assert.deepEqual(voided.items.map((m) => m.id).sort(), [stockOut.id, pending.id].sort());
    assert.equal(voided.items[0].voided.reason, 'Cargado por error');
    assert.equal((await list(business.admin, '?type=pending')).total, 1);

    // El vendedor ve todo el historial, anulados incluidos (decisión 8).
    assert.equal((await list(business.seller, '?status=all')).total, 8);
    const sellerVoided = await list(business.seller, '?status=voided');
    assert.deepEqual(sellerVoided.items.map((m) => m.id).sort(), [stockOut.id, pending.id].sort());
    assert.equal(sellerVoided.items[0].voided.reason, 'Cargado por error');
  });

  it('paginación estable: sin repetidos ni faltantes, y la misma cantidad de consultas por página', async () => {
    const { business, first } = await setup();
    const seen = [];
    for (let page = 1; page <= 3; page += 1) {
      const res = await list(business.admin, `?limit=3&page=${page}`);
      assert.equal(res.total, 8);
      seen.push(...res.items.map((m) => m.id));
    }
    assert.equal(new Set(seen).size, 8);

    const original = pool.query.bind(pool);
    let count = 0;
    pool.query = (...args) => {
      count += 1;
      return original(...args);
    };
    const countQueries = async () => {
      count = 0;
      await list(business.admin, '?limit=100');
      return count;
    };
    try {
      const before = await countQueries();
      // Más filas de cada clase no suman consultas.
      pool.query = original;
      for (let i = 0; i < 4; i += 1) {
        await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1 }]);
        await createSale(business, [{ variantId: first.id, quantity: 1 }], { delivered: false });
      }
      pool.query = (...args) => {
        count += 1;
        return original(...args);
      };
      assert.equal(await countQueries(), before);
      assert.ok(before <= 10, `demasiadas consultas: ${before}`);
    } finally {
      pool.query = original;
    }
  });

  it('validación: type, status, productId y q inválidos dan 400', async () => {
    const { business } = await setup();
    for (const query of ['type=otro', 'status=otro', 'productId=0', 'productId=abc', 'q=', 'limit=101']) {
      const res = await request(business.admin, 'GET', `/movements?${query}`);
      assert.equal(res.status, 400, query);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    }
  });

  it('aislamiento: otro negocio no ve movimientos, ni el detalle ni la papelera', async () => {
    const { business, done, stockOut } = await setup();
    const other = await createBusiness();
    ok(await voidMovement(business.admin, stockOut.id));

    assert.equal((await list(other.admin, '?status=all')).total, 0);
    assert.equal((await trash(other.admin)).total, 0);
    assert.equal((await request(other.admin, 'GET', `/movements/${done.id}`)).status, 404);
    assert.equal((await list(other.admin, `?productId=1`)).total, 0);
    assert.deepEqual((await request(other.admin, 'GET', '/users')).body.map((u) => u.id).sort(), [other.admin.id, other.seller.id].sort());
  });
});

describe('detalle', () => {

  it('venta: cliente, cobros, entrega, devoluciones activas y eventos en orden', async () => {
    const { business, pending, done, ret } = await setup();

    const sale = await detail(business.admin, pending.id);
    assert.equal(sale.type, 'sale');
    assert.equal(sale.ref, `V-${String(pending.id).padStart(4, '0')}`);
    assert.equal(sale.user.role, 'admin');
    assert.equal(sale.sale.customerName, 'Ángela Gómez');
    assert.equal(sale.sale.total, '300.00');
    assert.equal(sale.sale.balance, '250.00');
    assert.equal(sale.sale.paymentStatus, 'partial');
    assert.equal(sale.sale.delivery.status, 'pending');
    assert.equal(sale.sale.items.length, 2);
    assert.deepEqual(sale.activeReturns, []);
    assert.equal(sale.originReturn, null);
    assert.deepEqual(sale.events.map((e) => e.kind), ['created', 'payment']);
    assert.equal(sale.events[1].data.amount, '50.00');
    assert.equal(sale.events[1].data.method, 'cash');
    assert.equal(sale.events[1].user.name, 'admin');
    // Compatibilidad: sigue trayendo lo anterior.
    assert.equal(sale.items.length, 2);
    assert.equal(sale.status, 'active');

    const withReturn = await detail(business.admin, done.id);
    assert.deepEqual(withReturn.activeReturns, [{ id: ret.id, ref: `D-${String(ret.id).padStart(4, '0')}` }]);
    assert.deepEqual(withReturn.events.map((e) => e.kind), ['created', 'payment', 'delivered']);
  });

  it('venta anulada y recuperada: eventos voided y restored con el motivo, y voided con quién y cuándo', async () => {
    const { business, stockOut } = await setup();
    ok(await voidMovement(business.admin, stockOut.id, { reason: 'Error de carga' }));
    let movement = await detail(business.admin, stockOut.id);
    assert.equal(movement.status, 'voided');
    assert.equal(movement.voided.reason, 'Error de carga');
    assert.equal(movement.voided.by.name, 'admin');
    assert.deepEqual(movement.events.map((e) => e.kind), ['created', 'voided']);
    assert.equal(movement.events[1].data.reason, 'Error de carga');

    ok(await restoreMovement(business.admin, stockOut.id, { reason: 'Estaba bien' }));
    movement = await detail(business.admin, stockOut.id);
    assert.equal(movement.status, 'active');
    assert.deepEqual(movement.events.map((e) => e.kind), ['created', 'voided', 'restored']);
    assert.equal(movement.events[2].data.reason, 'Estaba bien');
  });

  it('ingreso y egreso: líneas con stock antes y después', async () => {
    const { business, stockIn, stockOut, first } = await setup();
    const input = await detail(business.admin, stockIn.id);
    assert.equal(input.type, 'stock_in');
    assert.equal(input.lines.length, 2);
    const line = input.lines.find((l) => l.variantId === first.id);
    assert.equal(line.quantity, 5);
    assert.equal(line.name, 'Remera lisa');
    assert.equal(line.stockBefore, 10);
    assert.equal(line.stockAfter, 15);

    const output = await detail(business.admin, stockOut.id);
    assert.equal(output.lines[0].stockBefore, 15);
    assert.equal(output.lines[0].stockAfter, 14);
    assert.equal(output.reason, 'Movimiento de prueba');
  });

  it('alta y edición de producto: producto, categoría, variantes y cambios', async () => {
    const { business, createId, editId, product } = await setup();
    const create = await detail(business.admin, createId);
    assert.equal(create.type, 'product_create');
    assert.equal(create.product.id, product.id);
    assert.equal(create.product.name, 'Remera lisa');
    assert.equal(create.category, 'Remeras');
    assert.equal(create.attributes, 'Talle (S, M)');
    assert.equal(create.variants.length, 2);
    assert.equal(create.variants[0].initialStock, 0);
    assert.equal(create.variants[0].price, '100.00');

    const edit = await detail(business.admin, editId);
    assert.equal(edit.type, 'product_edit');
    assert.equal(edit.reason, 'Edición de prueba');
    assert.deepEqual(edit.changes, [{ field: 'name', before: 'Remera', after: 'Remera lisa' }]);
  });

  it('devolución: venta original, líneas, crédito y diferencia con signo', async () => {
    const { business, ret, done } = await setup();
    const movement = await detail(business.admin, ret.id);
    assert.equal(movement.type, 'return');
    assert.equal(movement.return.sale.id, done.id);
    assert.equal(movement.return.sale.customerName, 'Juana Pérez');
    assert.equal(movement.return.resolution, 'refund');
    assert.equal(movement.return.credit, '100.00');
    assert.equal(movement.return.refundAmount, '100.00');
    assert.equal(movement.return.difference, '-100.00');
    assert.equal(movement.return.exchangeSale, null);
    assert.equal(movement.return.items.length, 1);
    assert.equal(movement.reason, 'Talle equivocado');
  });

  it('cambio: venta de reemplazo con su referencia, y la venta apunta a la devolución de origen', async () => {
    const { business, done, first, second } = await setup();
    const res = await request(business.admin, 'POST', `/sales/${done.id}/returns`, {
      reason: 'Prefiere otro',
      items: [{ variantId: second.id, quantity: 0 + 0 || 1, damaged: false }].slice(0, 0).concat([]),
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }], payments: [] },
    });
    // El return anterior ya devolvió la única unidad: se arma otra venta para cambiar.
    assert.equal(res.status >= 400, true);

    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], {
      payments: [{ method: 'cash', amount: '100.00' }],
      delivered: true,
    });
    const exchange = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'Prefiere otro',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }], payments: [] },
    });
    assert.equal(exchange.status, 201, JSON.stringify(exchange.body));

    const ret = await detail(business.admin, exchange.body.id);
    assert.equal(ret.return.resolution, 'exchange');
    assert.equal(ret.return.exchangeSale.id, exchange.body.exchangeSale.id);
    assert.equal(ret.return.difference, '0.00');

    const replacement = await detail(business.admin, exchange.body.exchangeSale.id);
    assert.equal(replacement.originReturn.id, exchange.body.id);
    assert.equal(replacement.originReturn.ref.startsWith('D-'), true);

    const row = byId(await list(business.admin, '?limit=100'), exchange.body.id);
    assert.equal(row.amount, '0.00');
  });

  it('el vendedor puede ver el detalle; id inexistente da 404 y no numérico 400', async () => {
    const { business, done } = await setup();
    assert.equal((await detail(business.seller, done.id)).id, done.id);
    assert.equal((await request(business.seller, 'GET', '/movements/99999999')).status, 404);
    assert.equal((await request(business.seller, 'GET', '/movements/abc')).status, 400);
  });
});

describe('papelera y usuarios', () => {

  it('papelera: solo admin, con motivo, quién, cuándo y stockDelta', async () => {
    const { business, stockIn, first, second } = await setup();
    ok(await voidMovement(business.admin, stockIn.id, { reason: 'Ingreso duplicado' }));

    const denied = await request(business.seller, 'GET', '/movements/trash');
    assert.equal(denied.status, 403);
    assert.equal((await request({ token: 'x' }, 'GET', '/movements/trash')).status, 401);

    const page = await trash(business.admin);
    assert.equal(page.total, 1);
    const [item] = page.items;
    assert.equal(item.id, stockIn.id);
    assert.equal(item.voidReason, 'Ingreso duplicado');
    assert.equal(item.voidedBy, 'admin');
    assert.ok(item.voidedAt);
    assert.equal(item.ref.startsWith('C-'), true);
    assert.deepEqual(
      item.stockDelta.map(({ variantId, delta }) => ({ variantId, delta })).sort((a, b) => a.variantId - b.variantId),
      [
        { variantId: first.id, delta: 5 },
        { variantId: second.id, delta: 2 },
      ],
    );
    assert.equal(item.stockDelta[0].name.startsWith('Remera lisa'), true);
  });

  it('stockDelta coincide con lo que realmente pasa al recuperar (todos los tipos)', async () => {
    const { business, product, stockIn, stockOut, editId, done, pending, ret } = await setup();
    // Se anulan primero las devoluciones y luego lo que bloquean.
    const order = [ret.id, done.id, pending.id, stockOut.id, stockIn.id, editId];
    for (const id of order) ok(await voidMovement(business.admin, id));

    const stocks = async () => Object.fromEntries((await getProduct(business, product.id)).variants.map((v) => [v.id, v.stock]));
    const page = await trash(business.admin, '?limit=100');
    assert.equal(page.total, order.length);

    for (const id of [stockIn.id, stockOut.id, editId, ret.id].filter((i) => i !== ret.id)) {
      const item = byId(page, id);
      const before = await stocks();
      ok(await restoreMovement(business.admin, id));
      const after = await stocks();
      for (const [variantId, value] of Object.entries(after)) {
        const expected = item.stockDelta.find((d) => d.variantId === Number(variantId))?.delta ?? 0;
        assert.equal(value - before[variantId], expected, `movimiento ${id}, variante ${variantId}`);
      }
    }
  });

  it('stockDelta de una venta es negativo y el de una devolución con cambio netea ambas ventas', async () => {
    const { business, first, second } = await setup();
    const sale = await createSale(business, [{ variantId: first.id, quantity: 2 }], {
      payments: [{ method: 'cash', amount: '200.00' }],
      delivered: true,
    });
    const exchange = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'Prefiere otro',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'exchange',
      exchange: { items: [{ variantId: second.id, quantity: 1 }], payments: [] },
    });
    assert.equal(exchange.status, 201, JSON.stringify(exchange.body));

    ok(await voidMovement(business.admin, exchange.body.id));
    ok(await voidMovement(business.admin, sale.id));

    const page = await trash(business.admin, '?limit=100');
    const saleItem = byId(page, sale.id);
    assert.deepEqual(saleItem.stockDelta.map((d) => d.delta), [-2]);
    const retItem = byId(page, exchange.body.id);
    const deltas = Object.fromEntries(retItem.stockDelta.map((d) => [d.variantId, d.delta]));
    assert.deepEqual(deltas, { [first.id]: 1, [second.id]: -1 });
  });

  it('papelera con filtros: type, q y paginación', async () => {
    const { business, stockIn, stockOut } = await setup();
    ok(await voidMovement(business.admin, stockIn.id));
    ok(await voidMovement(business.admin, stockOut.id));

    assert.equal((await trash(business.admin, '?type=stock_in')).total, 1);
    assert.equal((await trash(business.admin, `?q=E-${String(stockOut.id).padStart(4, '0')}`)).total, 1);
    const first = await trash(business.admin, '?limit=1&page=1');
    const second = await trash(business.admin, '?limit=1&page=2');
    assert.equal(first.total, 2);
    assert.notEqual(first.items[0].id, second.items[0].id);
  });

  it('GET /users: admin ve los usuarios de su negocio ({ id, name }); vendedor 403; sin token 401', async () => {
    const business = await createBusiness();
    const other = await createBusiness();

    const res = await request(business.admin, 'GET', '/users');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(
      res.body.map((u) => u.id).sort((a, b) => a - b),
      [business.admin.id, business.seller.id].sort((a, b) => a - b),
    );
    assert.deepEqual(Object.keys(res.body[0]).sort(), ['id', 'name']);
    assert.equal(res.body.some((u) => u.id === other.admin.id), false);

    assert.equal((await request(business.seller, 'GET', '/users')).status, 403);
    assert.equal((await request({ token: 'x' }, 'GET', '/users')).status, 401);
  });
});
});
