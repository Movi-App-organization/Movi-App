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
  editProduct,
  stockMovement,
  voidMovement,
  lastMovementId,
} from './helpers.js';

const BOM = '\uFEFF';

// Lector mínimo del CSV que arma la API (";" y comillas duplicadas): una fila = objeto por encabezado.
function parseCsv(text) {
  assert.ok(text.startsWith(BOM), 'falta el BOM');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 1; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ';') {
      row.push(cell);
      cell = '';
    } else if (char === '\r' && text[i + 1] === '\n') {
      rows.push([...row, cell]);
      row = [];
      cell = '';
      i += 1;
    } else cell += char;
  }
  const [headers, ...data] = rows;
  return { headers, rows: data.map((values) => Object.fromEntries(headers.map((h, i) => [h, values[i]]))) };
}

async function exportCsv(user, path) {
  const res = await rawResponse(user, path);
  assert.equal(res.status, 200, res.text);
  return parseCsv(res.text);
}

async function createPlain(business, name, extra = {}) {
  const res = await request(business.admin, 'POST', '/products', {
    name,
    categoryId: business.categoryIds[1],
    variants: [{ price: '90', cost: '40' }],
    ...extra,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

// "Remera" (Talle S y M, 10 unidades cada una) y "Gorra" (sin atributos, sin stock).
async function setup() {
  const business = await createBusiness();
  const shirt = await createProduct(business);
  const cap = await createPlain(business, 'Gorra');
  const [small, medium] = shirt.variants;
  return { business, shirt, cap, small, medium };
}

const PRODUCT_HEADERS = ['codigo', 'producto', 'categoria', 'Talle', 'precio', 'costo', 'stock', 'activo'];
const MOVEMENT_HEADERS = [
  'referencia', 'fecha', 'tipo', 'estado', 'usuario', 'cliente', 'proveedor', 'motivo', 'total', 'saldo', 'pago',
  'entrega', 'anulado_por', 'anulado_el', 'motivo_anulacion', 'producto', 'variante', 'codigo', 'cantidad',
  'precio_unitario', 'descuento', 'por_encargo', 'entregado',
];
const HISTORY_HEADERS = ['referencia', 'fecha', 'tipo', 'estado', 'usuario', 'unidades', 'cambios', 'motivo'];
const DATE_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

describe('exportar CSV', () => {
  before(startServer);
  after(stopServer);

  it('productos: una fila por variante, con producto sin atributos', async () => {
    const { business, small, medium, cap } = await setup();
    const { headers, rows } = await exportCsv(business.admin, '/products/export');

    assert.deepEqual(headers, PRODUCT_HEADERS);
    assert.deepEqual(
      rows.map((r) => Object.values(r)),
      [
        [cap.variants[0].code, 'Gorra', 'Buzos', '', '90', '40', '0', 'sí'],
        [small.code, 'Remera', 'Remeras', 'S', '100', '50', '10', 'sí'],
        [medium.code, 'Remera', 'Remeras', 'M', '100', '50', '10', 'sí'],
      ],
    );
  });

  it('productos: respeta q, categoryId, active y stock, y muestra las variantes inactivas', async () => {
    const { business, shirt, medium } = await setup();
    const names = async (query) => (await exportCsv(business.admin, `/products/export?${query}`)).rows.map((r) => r.producto);

    assert.deepEqual(await names('q=reme'), ['Remera', 'Remera']);
    assert.deepEqual(await names(`categoryId=${business.categoryIds[1]}`), ['Gorra']);
    assert.deepEqual(await names('stock=out'), ['Gorra']);
    assert.deepEqual(await names('active=false'), []);
    // limit y page no recortan la exportación.
    assert.equal((await names('limit=1&page=2')).length, 3);

    await pool.query('UPDATE variants SET stock = 0 WHERE id = ?', [medium.id]);
    await editProduct(business, shirt.id, { variants: { update: [{ id: medium.id, active: false }] } });
    const { rows } = await exportCsv(business.admin, '/products/export?q=reme');
    assert.deepEqual(rows.map((r) => r.activo), ['sí', 'no']);
  });

  it('productos: escapa comillas, ";" y saltos de línea, y protege las fórmulas', async () => {
    const business = await createBusiness();
    await createPlain(business, '=HYPERLINK("x";"y")');
    await createPlain(business, 'Gorra; "azul"\ngrande');
    const res = await rawResponse(business.admin, '/products/export');

    assert.ok(res.text.includes('"\'=HYPERLINK(""x"";""y"")"'), res.text);
    assert.ok(res.text.includes('"Gorra; ""azul""\ngrande"'), res.text);
  });

  it('cabeceras: tipo, nombre de archivo y Content-Disposition visible para el front', async () => {
    const { business, shirt } = await setup();
    const paths = {
      '/products/export': /^attachment; filename="productos-\d{4}-\d{2}-\d{2}\.csv"$/,
      [`/products/${shirt.id}/history/export`]: new RegExp(`^attachment; filename="historial-${shirt.id}-\\d{4}-\\d{2}-\\d{2}\\.csv"$`),
      '/movements/export': /^attachment; filename="movimientos-\d{4}-\d{2}-\d{2}\.csv"$/,
    };

    for (const [path, filename] of Object.entries(paths)) {
      const res = await rawResponse(business.admin, path, { Origin: 'http://localhost:5173' });
      assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8', path);
      assert.match(res.headers.get('content-disposition'), filename, path);
      assert.match(res.headers.get('access-control-expose-headers') ?? '', /Content-Disposition/i, path);
    }
  });

  it('historial: completo (más de 10), con los cambios en texto y los anulados', async () => {
    const { business, shirt, small } = await setup();
    for (let i = 0; i < 11; i += 1) await editProduct(business, shirt.id, { name: `Remera ${i}` });
    const editId = await editProduct(business, shirt.id, {
      variants: { update: [{ id: small.id, price: '120', stockAdjustment: -2 }] },
    });
    await editProduct(business, shirt.id, { name: 'Remera final' });
    const lastId = await lastMovementId(business, 'product_edit');
    assert.equal((await voidMovement(business.admin, lastId)).status, 200);

    const { headers, rows } = await exportCsv(business.admin, `/products/${shirt.id}/history/export`);

    assert.deepEqual(headers, HISTORY_HEADERS);
    assert.equal(rows.length, 14);
    assert.equal(rows[0].estado, 'Anulado');
    const edit = rows.find((r) => r.referencia === `P-${String(editId).padStart(4, '0')}`);
    assert.equal(edit.tipo, 'Edición');
    assert.equal(edit.estado, 'Activo');
    assert.equal(edit.usuario, 'admin');
    assert.equal(edit.unidades, '-2');
    assert.equal(edit.cambios, 'Precio S: 100 → 120 · Stock S: 10 → 8');
    assert.equal(edit.motivo, 'Edición de prueba');
    assert.match(edit.fecha, DATE_TIME);
    assert.equal(rows.at(-1).tipo, 'Alta de producto');
  });

  it('historial: baja y reactivación se nombran como en la pantalla', async () => {
    const { business, cap } = await setup();
    await editProduct(business, cap.id, { active: false });
    await editProduct(business, cap.id, { active: true });
    const { rows } = await exportCsv(business.admin, `/products/${cap.id}/history/export`);

    assert.deepEqual(rows.map((r) => r.tipo), ['Reactivación de producto', 'Baja de producto', 'Alta de producto']);
    assert.deepEqual(rows.map((r) => r.cambios), ['Producto activado', 'Producto desactivado', '']);
  });

  it('movimientos: una fila por ítem; la venta con entrega parcial dice por encargo y entregado', async () => {
    const { business, small, medium } = await setup();
    const sale = await createSale(business, [
      { variantId: small.id, quantity: 1 },
      { variantId: medium.id, quantity: 2, isBackorder: true },
    ]);
    const { headers, rows } = await exportCsv(business.admin, '/movements/export?type=sale');

    assert.deepEqual(headers, MOVEMENT_HEADERS);
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.equal(row.referencia, `V-${String(sale.id).padStart(4, '0')}`);
      assert.equal(row.tipo, 'Venta');
      assert.equal(row.cliente, 'Juana Pérez');
      assert.equal(row.total, '300');
      assert.equal(row.saldo, '300');
      assert.equal(row.pago, 'Pendiente');
      assert.equal(row.entrega, 'Parcial');
      assert.match(row.fecha, DATE_TIME);
    }
    const item = (r) => [r.producto, r.variante, r.codigo, r.cantidad, r.precio_unitario, r.por_encargo, r.entregado];
    assert.deepEqual(rows.map(item), [
      ['Remera', 'S', small.code, '1', '100', 'no', 'sí'],
      ['Remera', 'M', medium.code, '2', '100', 'sí', 'no'],
    ]);
  });

  it('movimientos: compra con proveedor, alta en una fila y anulados con su estado', async () => {
    const { business, small } = await setup();
    const res = await request(business.admin, 'POST', '/movements/stock-in', {
      supplierName: 'Textil Sur',
      items: [{ variantId: small.id, quantity: 3, unitCost: '60' }],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));

    let { rows } = await exportCsv(business.admin, '/movements/export?type=stock_in');
    assert.deepEqual(
      [rows[0].tipo, rows[0].proveedor, rows[0].total, rows[0].saldo, rows[0].pago, rows[0].precio_unitario],
      ['Compra', 'Textil Sur', '180', '180', 'Pendiente', '60'],
    );
    assert.deepEqual([rows[0].entrega, rows[0].por_encargo, rows[0].entregado], ['', '', '']);

    assert.equal((await voidMovement(business.admin, res.body.id, { reason: 'Duplicada' })).status, 200);
    ({ rows } = await exportCsv(business.admin, '/movements/export?status=all'));
    const voided = rows.find((r) => r.referencia === res.body.ref);
    assert.deepEqual([voided.estado, voided.anulado_por, voided.motivo_anulacion], ['Anulado', 'admin', 'Duplicada']);
    assert.match(voided.anulado_el, DATE_TIME);

    const created = rows.filter((r) => r.tipo === 'Alta de producto');
    assert.deepEqual(created.map((r) => [r.producto, r.variante, r.cantidad]).sort(), [['Gorra', '', ''], ['Remera', '', '']]);
  });

  it('movimientos: un cambio se distingue de una devolución y el monto va con signo', async () => {
    const { business, small, medium } = await setup();
    const sale = await createSale(business, [{ variantId: small.id, quantity: 2 }], {
      payments: [{ method: 'cash', amount: '200' }],
    });
    const doReturn = async (body) => {
      const res = await request(business.admin, 'POST', `/sales/${sale.id}/returns`, {
        reason: 'No le quedó',
        items: [{ variantId: small.id, quantity: 1, damaged: false }],
        ...body,
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
    };
    await doReturn({ resolution: 'refund', refundMethod: 'cash' });
    await doReturn({ resolution: 'exchange', exchange: { items: [{ variantId: medium.id, quantity: 1 }] } });

    const { rows } = await exportCsv(business.admin, '/movements/export?type=return');
    assert.deepEqual(rows.map((r) => [r.tipo, r.total]), [['Cambio', '0'], ['Devolución', '-100']]);
  });

  it('movimientos: respeta status, from/to, q y productId; from inválido es 400', async () => {
    const { business, small, cap } = await setup();
    const movement = await stockMovement(business, 'stock-in', [{ variantId: small.id, quantity: 1 }]);
    assert.equal((await voidMovement(business.admin, movement.id)).status, 200);
    const refs = async (query) => (await exportCsv(business.admin, `/movements/export?${query}`)).rows.map((r) => r.producto);

    assert.deepEqual(await refs(''), ['Gorra', 'Remera']);
    assert.deepEqual(await refs('status=voided'), ['Remera']);
    assert.deepEqual(await refs('from=2000-01-01&to=2000-01-02'), []);
    assert.deepEqual(await refs('q=gorra'), ['Gorra']);
    assert.deepEqual(await refs(`productId=${cap.id}`), ['Gorra']);
    assert.equal((await refs('limit=1')).length, 2);
    for (const query of ['from=2026-02-31', 'to=ayer']) {
      const res = await request(business.admin, 'GET', `/movements/export?${query}`);
      assert.equal(res.status, 400, query);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    }
  });

  it('el vendedor recibe 403 y sin token es 401', async () => {
    const { business, shirt } = await setup();
    for (const path of ['/products/export', `/products/${shirt.id}/history/export`, '/movements/export']) {
      const res = await request(business.seller, 'GET', path);
      assert.equal(res.status, 403, path);
      assert.equal(res.body.error.code, 'FORBIDDEN', path);
      assert.equal((await rawResponse({ token: 'x' }, path)).status, 401, path);
    }
  });

  it('cada negocio exporta solo lo suyo', async () => {
    const { business, shirt } = await setup();
    const other = await createBusiness();

    assert.deepEqual((await exportCsv(other.admin, '/products/export')).rows, []);
    assert.deepEqual((await exportCsv(other.admin, '/movements/export')).rows, []);
    assert.deepEqual((await exportCsv(other.admin, `/movements/export?productId=${shirt.id}`)).rows, []);
    assert.equal((await request(other.admin, 'GET', `/products/${shirt.id}/history/export`)).status, 404);
    assert.equal((await exportCsv(business.admin, '/products/export')).rows.length, 3);
  });

  it('más de 10.000 filas: EXPORT_TOO_LARGE en los tres', async () => {
    const business = await createBusiness();
    const cap = await createPlain(business, 'Gorra');
    const range = Array.from({ length: 10_000 }, (_, i) => i);
    // Con el alta ya hay 1 variante y 1 movimiento: quedan en 10.001.
    await pool.query('INSERT INTO variants (business_id, product_id, code, price, cost) VALUES ?', [
      range.map((i) => [business.id, cap.id, `X${business.id}-${i}`, 1, 1]),
    ]);
    const details = JSON.stringify({ productId: cap.id, changes: {} });
    await pool.query('INSERT INTO movements (business_id, user_id, type, reason, details) VALUES ?', [
      range.map(() => [business.id, business.admin.id, 'product_edit', 'Masivo', details]),
    ]);

    for (const path of ['/products/export', `/products/${cap.id}/history/export`, '/movements/export']) {
      const res = await request(business.admin, 'GET', path);
      assert.equal(res.status, 400, path);
      assert.equal(res.body.error.code, 'EXPORT_TOO_LARGE', path);
      assert.deepEqual(res.body.error.details, { limit: 10_000 }, path);
    }
  });

  it('cantidad de consultas fija, sin importar cuántas filas haya', async () => {
    const { business, shirt, small } = await setup();
    const paths = ['/products/export', `/products/${shirt.id}/history/export`, '/movements/export'];
    const measure = async (path) => {
      const original = pool.query.bind(pool);
      let count = 0;
      pool.query = (...args) => {
        count += 1;
        return original(...args);
      };
      try {
        await exportCsv(business.admin, path);
      } finally {
        pool.query = original;
      }
      return count;
    };
    const addRows = async (name) => {
      await createPlain(business, name);
      await editProduct(business, shirt.id, { name });
      await createSale(business, [{ variantId: small.id, quantity: 1 }]);
    };

    await addRows('Uno');
    const few = [];
    for (const path of paths) few.push(await measure(path));
    for (const name of ['Dos', 'Tres', 'Cuatro']) await addRows(name);
    for (const [i, path] of paths.entries()) assert.equal(await measure(path), few[i], path);
  });
});
