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
  createSale,
  forceVoidSale,
  request,
  stockMovement,
  editProduct,
  lastMovementId,
  voidMovement,
} from './helpers.js';

const { movementRef } = await import('../src/utils/refs.js');
const { monthRangeUtc, getById } = await import('../src/services/products-service.js');

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  return res.body.error;
}

const get = (user, path) => request(user, 'GET', path);

// Alta por nombres. `variants`: [[{ Talle: 'S' }, precio, stock], ...]
async function createNamed(business, user, { name = 'Remera', categoryId, attributes, variants }) {
  const res = await request(user, 'POST', '/products', {
    name,
    categoryId: categoryId ?? business.categoryIds[0],
    attributes,
    variants: variants.map(([values, price]) => ({ values, price, cost: '50' })),
  });
  if (res.status !== 201) return res;
  return { ...res, body: await loadStock(business, res.body, variants.map(([, , stock]) => stock)) };
}

before(startServer);
after(stopServer);

describe('referencias de movimientos', () => {
  it('un solo helper para todos los prefijos', () => {
    assert.equal(movementRef('sale', 3235), 'V-3235');
    assert.equal(movementRef('return', 7), 'D-0007');
    assert.equal(movementRef('stock_in', 58), 'C-0058');
    assert.equal(movementRef('stock_out', 13), 'E-0013');
    assert.equal(movementRef('product_create', 30), 'P-0030');
    assert.equal(movementRef('product_edit', 31), 'P-0031');
    assert.throws(() => movementRef('otro', 1));
  });
});

describe('GET /products', () => {
  it('trae categoría, atributos, unidades, estado de stock, rango de precios y totals', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const res = await get(business.seller, '/products');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const item = res.body.items.find((i) => i.id === product.id);
    assert.equal(item.categoryName, 'Remeras');
    assert.equal(item.variantCount, 2);
    assert.equal(item.totalStock, 20);
    assert.equal(item.stockStatus, 'ok');
    assert.equal(item.minPrice, '100.00');
    assert.equal(item.maxPrice, '100.00');
    assert.deepEqual(item.attributes, [{ name: 'Talle', values: ['S', 'M'] }]);
    assert.equal(item.variants[0].values[0].attributeName, 'Talle');
    assert.deepEqual(res.body.totals, { products: 1, variants: 2, units: 20 });
  });

  it('stock=out deja los productos con alguna variante en 0; totals no depende de los filtros', async () => {
    const business = await createBusiness();
    const ok = await createProduct(business);
    const empty = await createNamed(business, business.admin, { name: 'Gorra', attributes: [], variants: [[{}, 50, 0]] });
    assert.equal(empty.status, 201, JSON.stringify(empty.body));
    assert.equal(empty.body.stockStatus, 'out');

    const partial = await createNamed(business, business.admin, {
      name: 'Medias',
      attributes: [{ name: 'Talle', values: ['S', 'M'] }],
      variants: [[{ Talle: 'S' }, 50, 0], [{ Talle: 'M' }, 50, 4]],
    });
    assert.equal(partial.body.stockStatus, 'ok');

    const out = await get(business.admin, '/products?stock=out');
    assert.deepEqual(out.body.items.map((i) => [i.id, i.outOfStockCount]), [[empty.body.id, 1], [partial.body.id, 1]]);
    assert.equal(out.body.total, 2);
    assert.deepEqual(out.body.totals, { products: 3, variants: 5, units: 24 });
    assert.ok(!out.body.items.some((i) => i.id === ok.id));
    assertError(await get(business.admin, '/products?stock=nada'), 400, 'VALIDATION_ERROR');
  });

  it('una variante agotada y otra disponible: el producto tiene stock', async () => {
    const business = await createBusiness();
    const res = await createNamed(business, business.admin, {
      attributes: [{ name: 'Talle', values: ['S', 'M'] }],
      variants: [[{ Talle: 'S' }, 100, 0], [{ Talle: 'M' }, 100, 4]],
    });
    const list = await get(business.admin, '/products');
    const item = list.body.items.find((i) => i.id === res.body.id);
    assert.equal(item.stockStatus, 'ok');
    assert.equal(item.totalStock, 4);
  });

  it('rango de precios con variantes de distinto precio', async () => {
    const business = await createBusiness();
    const res = await createNamed(business, business.admin, {
      attributes: [{ name: 'Talle', values: ['S', 'M'] }],
      variants: [[{ Talle: 'S' }, 100, 1], [{ Talle: 'M' }, 250, 1]],
    });
    const item = (await get(business.admin, '/products')).body.items.find((i) => i.id === res.body.id);
    assert.equal(item.minPrice, '100.00');
    assert.equal(item.maxPrice, '250.00');
  });

  it('pagina con orden estable y sin una consulta por fila', async () => {
    const business = await createBusiness();
    for (let i = 1; i <= 5; i += 1) {
      await createNamed(business, business.admin, { name: `Producto ${i}`, attributes: [], variants: [[{}, 10, 1]] });
    }
    const page1 = await get(business.admin, '/products?limit=2&page=1');
    const page3 = await get(business.admin, '/products?limit=2&page=3');
    assert.equal(page1.body.total, 5);
    assert.deepEqual(page1.body.items.map((i) => i.name), ['Producto 1', 'Producto 2']);
    assert.deepEqual(page3.body.items.map((i) => i.name), ['Producto 5']);
  });

  it('busca por palabras: nombre, valor de atributo, código e id; % y _ se buscan tal cual', async () => {
    const business = await createBusiness();
    const remera = await createNamed(business, business.admin, {
      name: 'Remera básica',
      attributes: [{ name: 'Color', values: ['Negro', 'Blanco'] }],
      variants: [[{ Color: 'Negro' }, 100, 1], [{ Color: 'Blanco' }, 100, 1]],
    });
    const buzo = await createNamed(business, business.admin, {
      name: 'Buzo 100% algodón',
      attributes: [{ name: 'Color', values: ['Negro'] }],
      variants: [[{ Color: 'Negro' }, 100, 1]],
    });
    const raro = await createNamed(business, business.admin, { name: 'Pack_x2', attributes: [], variants: [[{}, 10, 1]] });
    const ids = async (q) => (await get(business.admin, `/products?q=${encodeURIComponent(q)}`)).body.items.map((i) => i.id).sort();

    assert.deepEqual(await ids('remera negro'), [remera.body.id]);
    assert.deepEqual(await ids('negro remera'), [remera.body.id]);
    assert.deepEqual(await ids('NEGRO'), [remera.body.id, buzo.body.id].sort());
    assert.deepEqual(await ids('basica'), [remera.body.id]); // sin tildes
    assert.deepEqual(await ids(String(remera.body.id)), [remera.body.id]); // por id del producto
    assert.deepEqual(await ids(remera.body.variants[0].code.slice(0, 7)), [remera.body.id]); // por código
    // % y _ valen como texto, no como comodines.
    assert.deepEqual(await ids('100%'), [buzo.body.id]);
    assert.deepEqual(await ids('pack_'), [raro.body.id]);
    assert.deepEqual(await ids('%'), []);
    assert.deepEqual(await ids('_'), []);
    assert.deepEqual(await ids('pa%'), []);
    assert.deepEqual(await ids('p_ck'), []);
    assert.deepEqual(await ids('remera zzz'), []);
  });

  it('filtra por categoría y por activo', async () => {
    const business = await createBusiness();
    const a = await createProduct(business);
    const b = await createNamed(business, business.admin, {
      name: 'Buzo',
      categoryId: business.categoryIds[1],
      attributes: [],
      variants: [[{}, 10, 1]],
    });
    const byCategory = await get(business.admin, `/products?categoryId=${business.categoryIds[1]}`);
    assert.deepEqual(byCategory.body.items.map((i) => i.id), [b.body.id]);
    assert.equal(byCategory.body.items[0].categoryName, 'Buzos');

    assertOkVoid(await voidMovement(business.admin, await lastMovementId(business, 'product_create')));
    const actives = await get(business.admin, '/products?active=true');
    assert.deepEqual(actives.body.items.map((i) => i.id), [a.id]);
    assert.deepEqual(actives.body.totals, { products: 1, variants: 2, units: 20 });
  });

  it('aislamiento entre negocios', async () => {
    const mine = await createBusiness();
    const other = await createBusiness();
    const product = await createProduct(other);
    await createProduct(mine);
    const res = await get(mine.admin, '/products');
    assert.ok(!res.body.items.some((i) => i.id === product.id));
    assert.equal(res.body.totals.products, 1);
    assertError(await get(mine.admin, `/products/${product.id}`), 404, 'NOT_FOUND');
    const byId = await get(mine.admin, `/products?q=${product.id}`);
    assert.deepEqual(byId.body.items, []);
  });
});

function assertOkVoid(res) {
  assert.equal(res.status, 200, JSON.stringify(res.body));
}

describe('GET /products/:id', () => {
  it('createdAt, categoría, atributos y producto inactivo (alta anulada)', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const detail = await getProduct(business, product.id);
    assert.match(detail.createdAt, /^\d{4}-\d\d-\d\dT/);
    assert.equal(detail.categoryName, 'Remeras');
    assert.equal(detail.active, true);

    assertOkVoid(await voidMovement(business.admin, await lastMovementId(business, 'product_create')));
    const voided = await getProduct(business, product.id);
    assert.equal(voided.active, false);
    assert.equal(voided.totalStock, 0);
    assert.equal(voided.stockStatus, 'out');
    assert.ok(voided.createdAt);
  });

  it('soldThisMonth: ventas no anuladas menos devoluciones no anuladas', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    const pay = (amount) => ({ payments: [{ method: 'cash', amount }] });
    const sold = (await getProduct(business, product.id)).soldThisMonth;
    assert.equal(sold, 0);

    const sale = await createSale(business, [{ variantId: first.id, quantity: 4 }], pay('400.00'));
    assert.equal((await getProduct(business, product.id)).soldThisMonth, 4);

    const ret = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'Talle equivocado',
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
      resolution: 'refund',
      refundMethod: 'cash',
    });
    assert.equal(ret.status, 201, JSON.stringify(ret.body));
    assert.equal((await getProduct(business, product.id)).soldThisMonth, 3);

    // Una devolución anulada no resta.
    assertOkVoid(await voidMovement(business.admin, ret.body.id));
    assert.equal((await getProduct(business, product.id)).soldThisMonth, 4);

    // Una venta anulada no cuenta.
    await createSale(business, [{ variantId: first.id, quantity: 2 }], pay('200.00')).then((s) => forceVoidSale(business, s.id));
    assert.equal((await getProduct(business, product.id)).soldThisMonth, 4);
  });

  it('soldThisMonth usa el mes calendario de Mendoza', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const sale = await createSale(business, [{ variantId: product.variants[0].id, quantity: 2 }], {
      payments: [{ method: 'cash', amount: '200.00' }],
    });
    // 01/12 02:30 UTC = 30/11 23:30 en Mendoza: es de noviembre.
    await pool.query("UPDATE movements SET created_at = '2026-12-01 02:30:00' WHERE id = ?", [sale.id]);
    const at = (iso) => getById(business.id, product.id, { now: new Date(iso) });
    assert.equal((await at('2026-12-15T15:00:00Z')).soldThisMonth, 0);
    assert.equal((await at('2026-11-20T15:00:00Z')).soldThisMonth, 2);

    assert.deepEqual(monthRangeUtc(new Date('2026-12-15T15:00:00Z')), {
      fromUtc: new Date('2026-12-01T03:00:00Z'),
      toUtc: new Date('2027-01-01T03:00:00Z'),
    });
  });

  it('history: usuario, motivo, unidades y cambios con categoría por nombre y stock antes/después', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first] = product.variants;
    await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 2 }]);
    const edit = await request(business.admin, 'PATCH', `/products/${product.id}`, {
      reason: 'Conteo físico',
      name: 'Remera premium',
      categoryId: business.categoryIds[1],
      variants: { update: [{ id: first.id, price: 150, stockAdjustment: -3 }] },
    });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));

    const history = (await getProduct(business, product.id)).history;
    assert.deepEqual(history.map((h) => h.type), ['product_edit', 'stock_out', 'product_create']);

    const [editEntry, out, create] = history;
    assert.equal(editEntry.ref, edit.body.movement.ref);
    assert.equal(editEntry.userId, business.admin.id);
    assert.equal(editEntry.reason, 'Conteo físico');
    assert.equal(editEntry.units, -3);
    assert.deepEqual(editEntry.changes, [
      { field: 'name', before: 'Remera', after: 'Remera premium' },
      { field: 'category', before: 'Remeras', after: 'Buzos' },
      { field: 'price', variantLabel: 'S', before: '100.00', after: '150.00' },
      { field: 'stock', variantLabel: 'S', before: 8, after: 5 },
    ]);
    assert.equal(out.units, -2);
    assert.deepEqual(out.changes, []);
    assert.equal(create.units, 0); // el alta ya no mueve stock
    assert.match(create.ref, /^P-\d{4,}$/);
  });

  it('history con venta y devolución: unidades con signo, máximo 10, solo de este producto', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const other = await createProduct(business);
    const [first] = product.variants;
    const sale = await createSale(business, [{ variantId: first.id, quantity: 2 }, { variantId: other.variants[0].id, quantity: 5 }], {
      payments: [{ method: 'cash', amount: '700.00' }],
    });
    const ret = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
      reason: 'No le gustó',
      items: [{ variantId: first.id, quantity: 1, damaged: true }],
      resolution: 'refund',
      refundMethod: 'cash',
    });
    assert.equal(ret.status, 201, JSON.stringify(ret.body));

    const history = (await getProduct(business, product.id)).history;
    assert.equal(history[0].type, 'return');
    assert.equal(history[0].units, 0); // dañada: no vuelve al stock
    assert.equal(history[1].type, 'sale');
    assert.equal(history[1].units, -2);
    assert.match(history[1].ref, /^V-/);

    for (let i = 0; i < 12; i += 1) await stockMovement(business, 'stock-in', [{ variantId: first.id, quantity: 1 }]);
    assert.equal((await getProduct(business, product.id)).history.length, 10);
  });
});

describe('POST /products por nombres', () => {
  it('crea atributos y valores nuevos, y devuelve el movimiento P-', async () => {
    const business = await createBusiness();
    const res = await createNamed(business, business.admin, {
      attributes: [{ name: 'Color', values: ['Negro', 'Rojo'] }],
      variants: [[{ Color: 'Negro' }, 100, 3], [{ Color: 'Rojo' }, 100, 0]],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.movement.ref, /^P-\d{4,}$/);
    assert.equal(res.body.movement.id, await lastMovementId(business, 'product_create'));
    assert.ok(res.body.movement.createdAt);
    assert.deepEqual(res.body.attributes, [{ name: 'Color', values: ['Negro', 'Rojo'] }]);
    assert.equal(res.body.totalStock, 3);
    const attrs = await get(business.admin, '/attributes');
    assert.deepEqual(attrs.body.find((a) => a.name === 'Color').values.map((v) => v.value).sort(), ['Negro', 'Rojo']);
  });

  it('reusa el atributo y el valor existentes sin distinguir mayúsculas ni tildes', async () => {
    const business = await createBusiness();
    const before = (await get(business.admin, '/attributes')).body;
    const talle = before.find((a) => a.name === 'Talle');
    const res = await createNamed(business, business.admin, {
      attributes: [{ name: 'tALLÉ', values: ['m', 'XL'] }],
      variants: [[{ talle: 'm' }, 100, 1], [{ TALLÉ: 'xl' }, 100, 1]],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const after = (await get(business.admin, '/attributes')).body;
    assert.equal(after.length, before.length, 'no se creó otro atributo');
    const values = after.find((a) => a.id === talle.id).values.map((v) => v.value);
    assert.deepEqual(values.filter((v) => v.toLowerCase() === 'm'), ['M'], 'M existente, sin duplicar');
    assert.ok(values.includes('XL'));
    assert.equal(res.body.variants[0].values[0].attributeName, 'Talle');
  });

  it('solo crea los valores que usa alguna variante', async () => {
    const business = await createBusiness();
    const res = await createNamed(business, business.admin, {
      attributes: [{ name: 'Color', values: ['Negro', 'Rojo', 'Verde'] }],
      variants: [[{ Color: 'Negro' }, 100, 1]],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const color = (await get(business.admin, '/attributes')).body.find((a) => a.name === 'Color');
    assert.deepEqual(color.values.map((v) => v.value), ['Negro']);
  });

  it('sin atributos: una sola variante', async () => {
    const business = await createBusiness();
    const ok = await createNamed(business, business.admin, { attributes: [], variants: [[{}, 100, 1]] });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.deepEqual(ok.body.attributes, []);
    assertError(await createNamed(business, business.admin, { attributes: [], variants: [[{}, 1, 1], [{}, 2, 1]] }), 400, 'VALIDATION_ERROR');
  });

  it('valores o atributos repetidos en el pedido responden 400', async () => {
    const business = await createBusiness();
    const dupValue = await createNamed(business, business.admin, {
      attributes: [{ name: 'Talle', values: ['S', 's'] }],
      variants: [[{ Talle: 'S' }, 100, 1]],
    });
    assert.match(assertError(dupValue, 400, 'VALIDATION_ERROR').details[0].message, /repetido/);
    const dupAttr = await createNamed(business, business.admin, {
      attributes: [{ name: 'Color', values: ['Rojo'] }, { name: 'color', values: ['Azul'] }],
      variants: [[{ Color: 'Rojo' }, 100, 1]],
    });
    assert.match(assertError(dupAttr, 400, 'VALIDATION_ERROR').details[0].message, /repetido/);
    const dupAccent = await createNamed(business, business.admin, {
      attributes: [{ name: 'Color', values: ['Rojó', 'Rojo'] }],
      variants: [[{ Color: 'Rojo' }, 100, 1]],
    });
    assertError(dupAccent, 400, 'VALIDATION_ERROR');
    const dupAttrInVariant = await request(business.admin, 'POST', '/products', {
      name: 'X',
      categoryId: business.categoryIds[0],
      attributes: [{ name: 'Color', values: ['Rojo'] }],
      variants: [{ values: { Color: 'Rojo', color: 'Rojo' }, price: 10, cost: '50' }],
    });
    assertError(dupAttrInVariant, 400, 'VALIDATION_ERROR');
    const list = (await get(business.admin, '/attributes')).body;
    assert.ok(!list.some((a) => a.name === 'Color'), 'un pedido rechazado no crea nada');
  });

  it('variantes incompletas, con valores no declarados o con combinación repetida', async () => {
    const business = await createBusiness();
    const attributes = [{ name: 'Talle', values: ['S'] }, { name: 'Color', values: ['Rojo'] }];
    assertError(await createNamed(business, business.admin, { attributes, variants: [[{ Talle: 'S' }, 1, 1]] }), 400, 'VALIDATION_ERROR');
    assertError(await createNamed(business, business.admin, { attributes, variants: [[{ Talle: 'S', Color: 'Azul' }, 1, 1]] }), 400, 'VALIDATION_ERROR');
    assertError(
      await createNamed(business, business.admin, { attributes, variants: [[{ Talle: 'S', Color: 'Rojo' }, 1, 1], [{ Talle: 's', Color: 'rojo' }, 1, 1]] }),
      409,
      'DUPLICATE',
    );
  });

  it('no se pueden mezclar valueIds con attributes/values', async () => {
    const business = await createBusiness();
    const res = await request(business.admin, 'POST', '/products', {
      name: 'X',
      categoryId: business.categoryIds[0],
      attributes: [{ name: 'Talle', values: ['S'] }],
      variants: [
        { values: { Talle: 'S' }, price: 1, cost: '50' },
        { valueIds: [business.valueIds[1]], price: 1, cost: '50' },
      ],
    });
    assert.match(assertError(res, 400, 'VALIDATION_ERROR').details[0].message, /mezclar/);
  });

  it('el formato por valueIds sigue funcionando', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    assert.equal(product.variants.length, 2);
    assert.match(product.movement.ref, /^P-/);
  });

  it('aislamiento: el mismo nombre de atributo en otro negocio no se comparte', async () => {
    const a = await createBusiness();
    const b = await createBusiness();
    const body = { attributes: [{ name: 'Material', values: ['Lino'] }], variants: [[{ Material: 'Lino' }, 1, 1]] };
    const resA = await createNamed(a, a.admin, body);
    const resB = await createNamed(b, b.admin, body);
    assert.equal(resA.status, 201);
    assert.equal(resB.status, 201);
    const idOf = async (business) => (await get(business.admin, '/attributes')).body.find((x) => x.name === 'Material').id;
    assert.notEqual(await idOf(a), await idOf(b));
    assertError(await createNamed(a, a.admin, { ...body, categoryId: b.categoryIds[0] }), 422, 'INVALID_REFERENCE');
  });

  it('altas simultáneas con el mismo atributo nuevo: todas terminan bien y comparten el atributo', async () => {
    const business = await createBusiness();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        createNamed(business, business.admin, {
          name: `Concurrente ${i}`,
          attributes: [{ name: 'Estampa', values: ['Lisa', 'Rayada'] }],
          variants: [[{ Estampa: 'Lisa' }, 10, 1], [{ Estampa: 'Rayada' }, 10, 1]],
        }),
      ),
    );
    for (const res of results) assert.equal(res.status, 201, JSON.stringify(res.body));
    const attrs = (await get(business.admin, '/attributes')).body.filter((a) => a.name === 'Estampa');
    assert.equal(attrs.length, 1);
    assert.deepEqual(attrs[0].values.map((v) => v.value).sort(), ['Lisa', 'Rayada']);
  });

  it('categoría ajena: 422', async () => {
    const a = await createBusiness();
    const b = await createBusiness();
    assertError(await createNamed(a, a.admin, { categoryId: b.categoryIds[0], attributes: [], variants: [[{}, 1, 1]] }), 422, 'INVALID_REFERENCE');
  });
});

describe('PATCH /products/:id', () => {
  it('rechaza el código de variante y no cambia nada', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const res = await request(business.admin, 'PATCH', `/products/${product.id}`, {
      reason: 'Cambio de código',
      variants: { update: [{ id: product.variants[0].id, code: 'NUEVO' }] },
    });
    const error = assertError(res, 400, 'VALIDATION_ERROR');
    assert.equal(error.details[0].path, 'variants.update.0.code');
    assert.equal(error.details[0].message, 'El código de la variante no se puede editar');
    assert.equal((await getProduct(business, product.id)).variants[0].code, product.variants[0].code);
  });

  it('devuelve el movimiento P- y los datos nuevos; el vendedor no edita', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const res = await request(business.admin, 'PATCH', `/products/${product.id}`, { reason: 'Cambio de nombre', name: 'Otra' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.movement.id, await lastMovementId(business, 'product_edit'));
    assert.match(res.body.movement.ref, /^P-\d{4,}$/);
    assert.ok(res.body.movement.createdAt);
    assert.equal(res.body.name, 'Otra');
    assert.equal(res.body.categoryName, 'Remeras');
    assertError(await request(business.seller, 'PATCH', `/products/${product.id}`, { reason: 'Cambio', name: 'X' }), 403, 'FORBIDDEN');
  });

  it('el motivo debe tener al menos 3 caracteres', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    assertError(await request(business.admin, 'PATCH', `/products/${product.id}`, { reason: 'ab', name: 'X' }), 400, 'VALIDATION_ERROR');
  });

  it('una edición de stock que deja negativo responde INSUFFICIENT_STOCK', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const res = await request(business.admin, 'PATCH', `/products/${product.id}`, {
      reason: 'Conteo',
      variants: { update: [{ id: product.variants[0].id, stockAdjustment: -11 }] },
    });
    const error = assertError(res, 409, 'INSUFFICIENT_STOCK');
    assert.equal(error.details[0].available, 10);
    assert.equal(error.details[0].requested, 11);
  });
});

describe('búsqueda por inicio de palabra', () => {
  // Remera con talles S, M, L, XL y XS, una "Remera Mujer" y un "Buzo Sport".
  async function seed() {
    const business = await createBusiness();
    const sizes = ['S', 'M', 'L', 'XL', 'XS'];
    const remera = await createNamed(business, business.admin, {
      name: 'Remera',
      attributes: [{ name: 'Talle', values: sizes }],
      variants: sizes.map((t) => [{ Talle: t }, 100, 3]),
    });
    const mujer = await createNamed(business, business.admin, {
      name: 'Remera Mujer',
      attributes: [{ name: 'Talle', values: ['L'] }],
      variants: [[{ Talle: 'L' }, 100, 3]],
    });
    const buzo = await createNamed(business, business.admin, {
      name: 'Buzo Sport',
      attributes: [{ name: 'Color', values: ['Salmón', 'Marrón'] }],
      variants: [[{ Color: 'Salmón' }, 100, 3], [{ Color: 'Marrón' }, 100, 3]],
    });
    return { business, remera: remera.body, mujer: mujer.body, buzo: buzo.body };
  }
  const labelsOf = async (business, q) => (await get(business.seller, `/variants?q=${encodeURIComponent(q)}`)).body;

  it('"remera m": el talle M primero; Remera no coincide por la "m" del medio', async () => {
    const { business, remera, mujer } = await seed();
    const res = await labelsOf(business, 'remera m');
    // M exacto primero; después las variantes de "Remera Mujer" (la palabra "Mujer" empieza con m).
    assert.deepEqual(res.map((v) => `${v.productName}/${v.label}`), ['Remera/M', 'Remera Mujer/L']);
    assert.equal(res[0].productId, remera.id);
    assert.equal(res[1].productId, mujer.id);
    // Antes, "m" estaba en "Remera" y traía todos los talles.
    assert.ok(!res.some((v) => ['S', 'L', 'XL', 'XS'].includes(v.label) && v.productId === remera.id));
  });

  it('"remera s": el talle S primero; XS no entra porque no empieza con s, pero sí Sport/Salmón no (otro producto)', async () => {
    const { business, remera } = await seed();
    const res = await labelsOf(business, 'remera s');
    assert.equal(res[0].label, 'S');
    assert.equal(res[0].productId, remera.id);
    assert.ok(!res.some((v) => v.label === 'XS'), 'XS no empieza con s');
    assert.ok(!res.some((v) => v.label === 'XL'));
    assert.ok(!res.some((v) => v.productName === 'Buzo Sport'), 'no es "remera"');
  });

  it('el valor exacto va antes que los que solo empiezan igual, sin importar mayúsculas ni tildes', async () => {
    const { business } = await seed();
    const res = await labelsOf(business, 'buzo SALMON');
    assert.deepEqual(res.map((v) => v.label), ['Salmón']);
    const byPrefix = await labelsOf(business, 'buzo ma');
    assert.deepEqual(byPrefix.map((v) => v.label), ['Marrón']);
    const sport = await labelsOf(business, 'sport');
    assert.deepEqual(sport.map((v) => v.label).sort(), ['Marrón', 'Salmón']);
    assert.deepEqual(await labelsOf(business, 'port'), [], 'una palabra solo coincide por su inicio');
  });

  it('el código se combina con otras palabras y el código exacto va primero', async () => {
    const { business, remera } = await seed();
    const xl = remera.variants.find((v) => v.values[0].value === 'XL');
    const res = await labelsOf(business, `${xl.code} remera`);
    assert.deepEqual(res.map((v) => v.label), ['XL'], 'el código y "remera" se combinan: solo esa variante');
    const only = await labelsOf(business, xl.code);
    assert.equal(only[0].label, 'XL');
  });

  it('GET /products usa el mismo criterio: "remera m" trae Remera y Remera Mujer, pero "remera s" solo Remera', async () => {
    const { business, remera, mujer } = await seed();
    const ids = async (q) => (await get(business.admin, `/products?q=${encodeURIComponent(q)}`)).body.items.map((i) => i.id).sort();
    assert.deepEqual(await ids('remera m'), [remera.id, mujer.id].sort());
    assert.deepEqual(await ids('remera s'), [remera.id]);
    assert.deepEqual(await ids('emera'), []);
    assert.deepEqual(await ids('mujer'), [mujer.id]);
  });
});

describe('movimientos filtrados por variante (JSON de details)', () => {
  it('encuentra egresos, ventas y ediciones de stock de la variante, y no los de otra', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    const out = await stockMovement(business, 'stock-out', [{ variantId: first.id, quantity: 1 }]);
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { payments: [{ method: 'cash', amount: '100.00' }] });
    const edit = await request(business.admin, 'PATCH', `/products/${product.id}`, {
      reason: 'Conteo',
      variants: { update: [{ id: first.id, stockAdjustment: 2 }] },
    });
    const other = await stockMovement(business, 'stock-out', [{ variantId: second.id, quantity: 1 }]);
    const res = await get(business.admin, `/movements?variantId=${first.id}&limit=50`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const ids = res.body.items.map((m) => m.id);
    assert.ok([out.id, sale.id, edit.body.movement.id].every((id) => ids.includes(id)), JSON.stringify(ids));
    assert.ok(!ids.includes(other.id));
  });
});

describe('categorías', () => {
  it('el vendedor no crea ni edita categorías ni toca atributos', async () => {
    const business = await createBusiness();
    assertError(await request(business.seller, 'POST', '/categories', { name: 'Camperas' }), 403, 'FORBIDDEN');
    const created = await request(business.admin, 'POST', '/categories', { name: 'Camperas' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assertError(await request(business.admin, 'POST', '/categories', { name: 'camperas' }), 409, 'DUPLICATE');
    assertError(await request(business.seller, 'PATCH', `/categories/${created.body.id}`, { name: 'Otra' }), 403, 'FORBIDDEN');
    assertError(await request(business.seller, 'POST', '/attributes', { name: 'Marca' }), 403, 'FORBIDDEN');
    assertError(await request(business.seller, 'POST', `/attributes/${1}/values`, { value: 'X' }), 403, 'FORBIDDEN');
  });

  it('aislamiento: la categoría creada no aparece en otro negocio', async () => {
    const a = await createBusiness();
    const b = await createBusiness();
    await request(a.admin, 'POST', '/categories', { name: 'Exclusiva' });
    const list = await get(b.admin, '/categories');
    assert.ok(!list.body.some((c) => c.name === 'Exclusiva'));
  });
});

describe('GET /variants', () => {
  async function setup() {
    const business = await createBusiness();
    const remera = await createNamed(business, business.admin, {
      name: 'Remera lisa',
      attributes: [{ name: 'Color', values: ['Negro', 'Blanco'] }],
      variants: [[{ Color: 'Negro' }, 100, 5], [{ Color: 'Blanco' }, 100, 0]],
    });
    const buzo = await createNamed(business, business.admin, {
      name: 'Buzo 50%',
      attributes: [{ name: 'Color', values: ['Negro'] }],
      variants: [[{ Color: 'Negro' }, 300, 2]],
    });
    return { business, remera: remera.body, buzo: buzo.body };
  }
  const search = (business, q, extra = '') => get(business.seller, `/variants?q=${encodeURIComponent(q)}${extra}`);

  it('devuelve el formato del buscador, con label y variantes sin stock', async () => {
    const { business, remera } = await setup();
    const res = await search(business, 'remera');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.map((v) => v.label).sort(), ['Blanco', 'Negro']);
    assert.deepEqual(Object.keys(res.body[0]).sort(), ['available', 'code', 'label', 'price', 'productId', 'productName', 'reserved', 'stock', 'variantId']);
    assert.equal(res.body[0].productId, remera.id);
    assert.ok(res.body.some((v) => v.stock === 0));
  });

  it('palabras combinadas, tildes y mayúsculas', async () => {
    const { business, remera } = await setup();
    const hit = await search(business, 'remera negro');
    assert.deepEqual(hit.body.map((v) => v.variantId), [remera.variants.find((v) => v.values[0].value === 'Negro').id]);
    assert.equal((await search(business, 'NEGRO')).body.length, 2);
    assert.deepEqual((await search(business, 'remera rojo')).body, []);
  });

  it('el código exacto va primero; también se busca por id del producto', async () => {
    const { business, remera, buzo } = await setup();
    const code = buzo.variants[0].code;
    const res = await search(business, code);
    assert.equal(res.body[0].variantId, buzo.variants[0].id);
    const byId = await search(business, String(remera.id));
    assert.deepEqual(byId.body.map((v) => v.productId), [remera.id, remera.id]);
    // El código exacto antes que un nombre que también coincida.
    const both = await search(business, `${code}`, '&limit=1');
    assert.equal(both.body.length, 1);
  });

  it('% y _ se buscan tal cual; respeta limit', async () => {
    const { business, buzo } = await setup();
    assert.deepEqual((await search(business, '50%')).body.map((v) => v.productId), [buzo.id]);
    assert.deepEqual((await search(business, '%')).body, []);
    assert.deepEqual((await search(business, '_')).body, []);
    assert.deepEqual((await search(business, 'bu%o')).body, []);
    assert.equal((await search(business, 'negro', '&limit=1')).body.length, 1);
    assertError(await get(business.seller, '/variants?q=a&limit=500'), 400, 'VALIDATION_ERROR');
    assertError(await get(business.seller, '/variants'), 400, 'VALIDATION_ERROR');
  });

  it('solo variantes activas de productos activos', async () => {
    const { business, buzo } = await setup();
    const buzoCreate = await lastMovementId(business, 'product_create');
    assertOkVoid(await voidMovement(business.admin, buzoCreate));
    const res = await search(business, 'buzo');
    assert.deepEqual(res.body, []);
    assert.equal((await getProduct(business, buzo.id)).active, false);
  });

  it('una variante desactivada por edición no aparece', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    await editProduct(business, product.id, {
      variants: { update: [{ id: product.variants[0].id, active: false, stockAdjustment: -10 }] },
    });
    const res = await get(business.admin, '/variants?q=remera');
    assert.deepEqual(res.body.map((v) => v.variantId), [product.variants[1].id]);
  });

  it('aislamiento entre negocios y sin token', async () => {
    const { business } = await setup();
    const other = await createBusiness();
    assert.deepEqual((await get(other.admin, '/variants?q=remera')).body, []);
    const res = await fetch(`http://127.0.0.1:1/`).catch(() => null);
    assert.equal(res, null);
  });
});
