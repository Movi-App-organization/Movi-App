// Importación de productos: plantilla, vista previa (dryRun) y confirmación.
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
  rawRequest,
  voidMovement,
  getProduct,
} from './helpers.js';

const TEMPLATE = '/products/import/template';
const PREVIEW = '/products/import?dryRun=true';
const CONFIRM = '/products/import';

const row = (number, producto, extra = {}) => ({
  row: number,
  producto,
  categoria: 'Remeras',
  attributes: {},
  precio: '100',
  costo: '50',
  stock: '1',
  ...extra,
});

const preview = (business, rows) => request(business.admin, 'POST', PREVIEW, { rows });
const confirm = (business, rows) => request(business.admin, 'POST', CONFIRM, { rows });

const TABLES = [
  'categories',
  'products',
  'variants',
  'variant_values',
  'attributes',
  'attribute_values',
  'movements',
  'movement_items',
  'purchases',
];

async function counts(business) {
  const result = {};
  for (const table of TABLES) {
    const [rows] = await pool.query(`SELECT COUNT(*) AS n FROM ${table} WHERE business_id = ?`, [business.id]);
    result[table] = Number(rows[0].n);
  }
  return result;
}

async function movements(business) {
  const [rows] = await pool.query(
    'SELECT id, type, status, reason FROM movements WHERE business_id = ? ORDER BY id',
    [business.id],
  );
  return rows;
}

async function products(business) {
  const res = await request(business.admin, 'GET', '/products?limit=100');
  return Promise.all(res.body.items.map((item) => getProduct(business, item.id)));
}

describe('importar productos', () => {
  before(startServer);
  after(stopServer);

  describe('permisos', () => {
    it('el vendedor recibe 403 en los tres endpoints y sin token 401; no se escribe nada', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      const body = { rows: [row(2, 'Gorra')] };
      assert.equal((await request(business.seller, 'GET', TEMPLATE)).status, 403);
      assert.equal((await request(business.seller, 'POST', PREVIEW, body)).status, 403);
      assert.equal((await request(business.seller, 'POST', CONFIRM, body)).status, 403);
      assert.equal((await rawRequest('GET', TEMPLATE)).status, 401);
      assert.equal((await rawRequest('POST', CONFIRM, body)).status, 401);
      assert.deepEqual(await counts(business), before);
    });
  });

  describe('plantilla', () => {
    it('solo encabezados: las columnas fijas y los atributos del negocio', async () => {
      const business = await createBusiness();
      await pool.query('INSERT INTO attributes (business_id, name) VALUES (?, ?), (?, ?)', [
        business.id, 'Color', business.id, 'Stock',
      ]);
      const res = await rawResponse(business.admin, TEMPLATE);
      assert.equal(res.status, 200, res.text);
      assert.match(res.headers.get('content-disposition'), /plantilla-productos\.csv/);
      // Un atributo que se llame como una columna fija no se repite.
      assert.equal(res.text, '\uFEFFproducto;categoria;Color;Talle;precio;costo;stock\r\n');
    });
  });

  describe('forma del pedido', () => {
    it('dryRun mal escrito, body mal formado o sin filas: 400 sin guardar', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      const body = { rows: [row(2, 'Gorra')] };
      for (const path of ['/products/import?dryRun=1', '/products/import?dryRun=', '/products/import?dryrun=true']) {
        const res = await request(business.admin, 'POST', path, body);
        assert.equal(res.status, 400, path);
        assert.equal(res.body.error.code, 'VALIDATION_ERROR', path);
      }
      for (const bad of [{}, { rows: [] }, { rows: [{ producto: 'x' }] }, { rows: 'x' }]) {
        assert.equal((await request(business.admin, 'POST', CONFIRM, bad)).body.error.code, 'VALIDATION_ERROR');
      }
      assert.deepEqual(await counts(business), before);
    });

    it('más de 1000 filas: 413 TOO_MANY_ROWS; más de 1 MB: 413 PAYLOAD_TOO_LARGE', async () => {
      const business = await createBusiness();
      const many = Array.from({ length: 1001 }, (_, i) => row(i + 2, `P${i}`));
      const res = await confirm(business, many);
      assert.equal(res.status, 413, JSON.stringify(res.body).slice(0, 200));
      assert.equal(res.body.error.code, 'TOO_MANY_ROWS');
      const huge = await confirm(business, [row(2, 'x'.repeat(1_100_000))]);
      assert.equal(huge.status, 413);
      assert.equal(huge.body.error.code, 'PAYLOAD_TOO_LARGE');
      assert.equal((await counts(business)).products, 0);
    });
  });

  describe('vista previa', () => {
    it('resume productos, variantes, unidades y lo nuevo, sin escribir nada', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      const res = await preview(business, [
        row(2, 'Remera Básica', { attributes: { talle: 's', Color: 'Negro' }, stock: '5' }),
        row(3, 'remera basica ', { categoria: 'REMERAS', attributes: { TALLE: 'XL', color: 'negro' }, stock: '' }),
        row(4, 'Gorra', { categoria: 'buzos', stock: 3 }),
      ]);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body, {
        ok: true,
        summary: {
          products: 2,
          variants: 3,
          units: 8,
          newCategories: [],
          newAttributes: ['Color'],
          newValues: [
            { attribute: 'Color', value: 'Negro' },
            { attribute: 'Talle', value: 'XL' },
          ],
        },
        errors: [],
      });
      assert.deepEqual(await counts(business), before);
    });

    async function errorsOf(business, rows) {
      const res = await preview(business, rows);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.ok, res.body.errors.length === 0);
      for (const error of res.body.errors) assert.ok(error.message, JSON.stringify(error));
      return res.body.errors.map((e) => `${e.row} ${e.field} ${e.code}`);
    }

    it('obligatorios, montos, stock y largos, fila por fila', async () => {
      const business = await createBusiness();
      assert.deepEqual(
        await errorsOf(business, [
          row(2, '', { categoria: '', precio: '', costo: undefined }),
          row(3, 'B', { precio: '15000,00', costo: '15.000' }),
          row(4, 'C', { precio: '10.50', costo: '-1', stock: '-2' }),
          row(5, 'D', { stock: '1.5' }),
          row(6, 'E', { stock: '1000001' }),
          row(7, 'x'.repeat(151), { attributes: { ['a'.repeat(51)]: 'v' } }),
          row(8, 'F', { attributes: { Talle: 'v'.repeat(51) } }),
          row(9, 'G', { categoria: 'c'.repeat(101) }),
          row(10, 'H', { attributes: { codigo: '00000101', Activo: 'Sí' } }),
          row(11, 'I', { attributes: { Talle: 'S', talle: 'M' } }),
          row(12, 'J', { attributes: { '': 'S' } }),
          row(13, 'K', { attributes: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`A${i}`, 'v'])) }),
          row(14, 'L', { precio: '100.00', costo: 0, stock: 0 }),
        ]),
        [
          '2 producto REQUIRED',
          '2 categoria REQUIRED',
          '2 precio REQUIRED',
          '2 costo REQUIRED',
          '3 precio INVALID_AMOUNT',
          '3 costo INVALID_AMOUNT',
          '4 precio INVALID_AMOUNT',
          '4 costo INVALID_AMOUNT',
          '4 stock INVALID_STOCK',
          '5 stock INVALID_STOCK',
          '6 stock INVALID_STOCK',
          '7 producto TOO_LONG',
          `7 ${'a'.repeat(51)} TOO_LONG`,
          '8 Talle TOO_LONG',
          '9 categoria TOO_LONG',
          '10 codigo RESERVED_COLUMN',
          '10 Activo RESERVED_COLUMN',
          '11 talle DUPLICATE_ATTRIBUTE',
          '12 attributes REQUIRED',
          '13 attributes TOO_MANY_ATTRIBUTES',
        ],
      );
    });

    it('errores entre filas: categorías distintas, combinación repetida y atributos distintos', async () => {
      const business = await createBusiness();
      assert.deepEqual(
        await errorsOf(business, [
          row(2, 'A', { attributes: { Talle: 'S' } }),
          row(3, 'a', { categoria: 'Buzos', attributes: { Talle: 'M' } }),
          row(4, 'A', { attributes: { talle: 's' } }),
          row(5, 'A', { attributes: { Color: 'Rojo' } }),
          row(6, 'A'),
          row(7, 'B'),
          row(8, 'B'),
          ...Array.from({ length: 201 }, (_, i) => row(100 + i, 'C', { attributes: { Talle: `T${i}` } })),
        ]),
        [
          '3 categoria CONFLICTING_CATEGORY',
          '4 producto DUPLICATE_ROW',
          '5 attributes INCONSISTENT_ATTRIBUTES',
          '6 attributes INCONSISTENT_ATTRIBUTES',
          '8 producto DUPLICATE_ROW',
          '300 producto TOO_MANY_VARIANTS',
        ],
      );
    });

    it('un producto que ya existe (en otra categoría y aunque esté de baja) es error', async () => {
      const business = await createBusiness();
      const shirt = await createProduct(business);
      await request(business.admin, 'PATCH', `/products/${shirt.id}`, { reason: 'Baja', active: false });
      const res = await preview(business, [row(2, 'REMERA', { categoria: 'Buzos' })]);
      assert.deepEqual(res.body.errors, [
        { row: 2, field: 'producto', code: 'DUPLICATE', message: 'Ya existe un producto llamado "Remera"' },
      ]);
    });
  });

  describe('categorías nuevas', () => {
    const approve = (business, rows, createCategories) =>
      request(business.admin, 'POST', CONFIRM, { rows, createCategories });
    const inCategory = (number, producto, categoria, extra) => row(number, producto, { categoria, ...extra });

    async function categoryNames(business) {
      const [rows] = await pool.query('SELECT name FROM categories WHERE business_id = ? ORDER BY name', [business.id]);
      return rows.map((r) => r.name);
    }

    it('dryRun: las desconocidas van en newCategories, con sus productos, sin error y sin crear nada', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      const rows = [
        inCategory(2, 'Campera', 'Camperas', { attributes: { Talle: 'S' } }),
        inCategory(3, 'Campera', 'CAMPERAS', { attributes: { Talle: 'M' } }),
        inCategory(4, 'Parka', 'camperas '),
        inCategory(5, 'Media', 'Accesorios'),
        inCategory(6, 'Remera', 'remeras'),
      ];
      // Con o sin createCategories, la vista previa no exige la aprobación.
      for (const body of [{ rows }, { rows, createCategories: [] }]) {
        const res = await request(business.admin, 'POST', PREVIEW, body);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.equal(res.body.ok, true);
        assert.deepEqual(res.body.summary.newCategories, [
          { name: 'Accesorios', products: 1 },
          { name: 'Camperas', products: 2 },
        ]);
      }
      assert.deepEqual(await counts(business), before);
    });

    it('aprobada: se crea con el texto de la primera fila, sin mayúsculas ni tildes al comparar', async () => {
      const business = await createBusiness();
      const res = await approve(
        business,
        [inCategory(2, 'Campera', 'Algodón'), inCategory(3, 'Parka', 'ALGODON'), inCategory(4, 'Remera', 'RÉMERAS')],
        ['algodon', 'No usada'],
      );
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(res.body.summary.newCategories, [{ name: 'Algodón', products: 2 }]);
      assert.deepEqual(await categoryNames(business), ['Algodón', 'Buzos', 'Remeras']);
      const byName = new Map((await products(business)).map((p) => [p.name, p.categoryName]));
      assert.deepEqual([byName.get('Campera'), byName.get('Parka'), byName.get('Remera')], ['Algodón', 'Algodón', 'Remeras']);
    });

    it('sin aprobar (o desmarcada una de varias): INVALID_CATEGORY en sus filas y no se crea ninguna', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      const rows = [inCategory(2, 'Campera', 'Camperas'), inCategory(3, 'Media', 'Accesorios')];
      for (const [approved, failing] of [[undefined, [2, 3]], [['Camperas'], [3]]]) {
        const res = await approve(business, rows, approved);
        assert.equal(res.status, 400, JSON.stringify(res.body));
        assert.equal(res.body.error.code, 'IMPORT_INVALID');
        assert.deepEqual(res.body.error.details.map((e) => [e.row, e.code]), failing.map((n) => [n, 'INVALID_CATEGORY']));
      }
      assert.deepEqual(await counts(business), before);
    });

    it('desmarcada y ya sin sus filas: se crean solo las aprobadas', async () => {
      const business = await createBusiness();
      const res = await approve(business, [inCategory(2, 'Campera', 'Camperas')], ['Camperas']);
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(await categoryNames(business), ['Buzos', 'Camperas', 'Remeras']);
    });

    it('nombre de más de 100 caracteres: TOO_LONG, no se ofrece crearla', async () => {
      const business = await createBusiness();
      const name = 'c'.repeat(101);
      const res = await preview(business, [inCategory(2, 'Campera', name)]);
      assert.deepEqual(res.body.summary.newCategories, []);
      assert.deepEqual(res.body.errors.map((e) => e.code), ['TOO_LONG']);
      assert.equal((await approve(business, [inCategory(2, 'Campera', name)], [name])).status, 400);
      assert.equal((await approve(business, [inCategory(2, 'Campera', 'c'.repeat(100))], ['c'.repeat(100)])).status, 201);
    });

    it('todo o nada: si falla la carga, tampoco queda la categoría', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      await pool.query(`CREATE TRIGGER import_test_fail BEFORE INSERT ON movement_items FOR EACH ROW
        IF NEW.business_id = ${Number(business.id)} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'falla de prueba'; END IF`);
      try {
        const res = await approve(business, [inCategory(2, 'Campera', 'Camperas')], ['Camperas']);
        assert.equal(res.status, 500, JSON.stringify(res.body));
        assert.deepEqual(await counts(business), before);
      } finally {
        await pool.query('DROP TRIGGER import_test_fail');
      }
    });

    it('otro pedido la crea al mismo tiempo: se reutiliza y no se cuenta como creada', async () => {
      const business = await createBusiness();
      const other = await pool.getConnection();
      try {
        // Sin confirmar todavía: la importación no la ve y su INSERT tiene que esperar.
        await other.beginTransaction();
        await other.query('INSERT INTO categories (business_id, name) VALUES (?, ?)', [business.id, 'Camperas']);
        const pending = approve(business, [inCategory(2, 'Campera', 'camperas')], ['camperas']);
        await new Promise((resolve) => setTimeout(resolve, 500));
        await other.commit();
        const res = await pending;
        assert.equal(res.status, 201, JSON.stringify(res.body));
        assert.deepEqual(res.body.summary.newCategories, []);
      } finally {
        other.release();
      }
      assert.deepEqual(await categoryNames(business), ['Buzos', 'Camperas', 'Remeras']);
      assert.equal((await products(business))[0].categoryName, 'Camperas');
    });

    it('solo admin: el vendedor no crea categorías importando', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      const body = { rows: [inCategory(2, 'Campera', 'Camperas')], createCategories: ['Camperas'] };
      assert.equal((await request(business.seller, 'POST', CONFIRM, body)).status, 403);
      assert.deepEqual(await counts(business), before);
    });
  });

  describe('confirmación', () => {
    it('crea productos, variantes, valores y una sola compra, sin datos de pago', async () => {
      const business = await createBusiness();
      const res = await confirm(business, [
        row(2, 'Remera Básica', { attributes: { talle: 's', ' Color ': ' Negro ' }, precio: '150', stock: '5' }),
        row(3, 'Remera Básica', { attributes: { Talle: 'XL', color: 'NEGRO' }, stock: '' }),
        row(4, 'Gorra', { categoria: 'Buzos', stock: '2' }),
        row(5, 'Media', { stock: '0' }),
      ]);
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.ok, true);
      assert.deepEqual([res.body.summary.products, res.body.summary.variants, res.body.summary.units], [3, 4, 7]);

      const all = await movements(business);
      assert.deepEqual(all.map((m) => m.type), ['product_create', 'product_create', 'product_create', 'stock_in']);
      assert.ok(all.every((m) => m.reason === 'Importación CSV'), JSON.stringify(all));
      assert.equal(res.body.stockInRef, `C-${String(all[3].id).padStart(4, '0')}`);

      const byName = new Map((await products(business)).map((p) => [p.name, p]));
      const shirt = byName.get('Remera Básica');
      assert.deepEqual(shirt.variants.map((v) => [v.stock, v.price, v.cost]), [[5, '150.00', '50.00'], [0, '100.00', '50.00']]);
      assert.deepEqual(
        shirt.variants.map((v) => v.values.map((x) => `${x.attributeName}=${x.value}`).sort()),
        [['Color=Negro', 'Talle=S'], ['Color=Negro', 'Talle=XL']],
      );
      assert.equal(byName.get('Gorra').categoryName, 'Buzos');
      assert.equal(byName.get('Gorra').totalStock, 2);
      assert.deepEqual(byName.get('Media').variants.map((v) => [v.stock, v.values.length]), [[0, 0]]);

      // El stock entra solo por la compra (2 líneas: las que traen stock), sin fila de pagos.
      const n = await counts(business);
      assert.deepEqual([n.movement_items, n.purchases], [2, 0]);
      const unpaid = await request(business.admin, 'GET', '/movements?type=purchase_unpaid');
      assert.equal(unpaid.body.items.length, 0);
    });

    it('reutiliza el atributo y el valor existentes aunque cambien mayúsculas y tildes', async () => {
      const business = await createBusiness();
      await pool.query('INSERT INTO attributes (business_id, name) VALUES (?, ?)', [business.id, 'Diseño']);
      const before = await counts(business);
      const res = await confirm(business, [row(2, 'Gorra', { attributes: { DISENO: 'Liso', TÁLLE: 'm' } })]);
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(res.body.summary.newAttributes, []);
      assert.deepEqual(res.body.summary.newValues, [{ attribute: 'Diseño', value: 'Liso' }]);
      const after = await counts(business);
      assert.deepEqual([after.attributes, after.attribute_values], [before.attributes, before.attribute_values + 1]);
    });

    it('sin stock en ninguna fila no genera compra', async () => {
      const business = await createBusiness();
      const res = await confirm(business, [row(2, 'Gorra', { stock: '' }), row(3, 'Media', { stock: '0' })]);
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.stockInRef, null);
      assert.deepEqual((await movements(business)).map((m) => m.type), ['product_create', 'product_create']);
    });

    it('con una fila mal no guarda nada: 400 IMPORT_INVALID con la lista', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      const res = await confirm(business, [row(2, 'Gorra'), row(3, 'Media', { precio: '1,5' })]);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'IMPORT_INVALID');
      assert.deepEqual(res.body.error.details.map((e) => `${e.row} ${e.code}`), ['3 INVALID_AMOUNT']);
      assert.deepEqual(await counts(business), before);
    });

    it('si falla al final (la compra), se deshace todo', async () => {
      const business = await createBusiness();
      const before = await counts(business);
      await pool.query(`CREATE TRIGGER import_test_fail BEFORE INSERT ON movement_items FOR EACH ROW
        IF NEW.business_id = ${Number(business.id)} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'falla de prueba'; END IF`);
      try {
        const res = await confirm(business, [row(2, 'Gorra', { attributes: { Color: 'Azul' } })]);
        assert.equal(res.status, 500, JSON.stringify(res.body));
        assert.deepEqual(await counts(business), before);
      } finally {
        await pool.query('DROP TRIGGER import_test_fail');
      }
      // El candado quedó libre: la siguiente importación entra.
      assert.equal((await confirm(business, [row(2, 'Gorra')])).status, 201);
    });

    it('si el producto se creó entre la vista previa y confirmar: 409 DUPLICATE, nada escrito', async () => {
      const business = await createBusiness();
      const rows = [row(2, 'Gorra'), row(3, 'Remera')];
      assert.equal((await preview(business, rows)).body.ok, true);
      await createProduct(business);
      const before = await counts(business);
      const res = await confirm(business, rows);
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, 'DUPLICATE');
      assert.deepEqual(res.body.error.details.map((e) => e.row), [3]);
      assert.deepEqual(await counts(business), before);
    });

    it('dos confirmaciones a la vez: una entra y la otra responde DUPLICATE', async () => {
      const business = await createBusiness();
      const rows = [row(2, 'Gorra'), row(3, 'Media')];
      const results = await Promise.all([confirm(business, rows), confirm(business, rows)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results));
      assert.equal(results.find((r) => r.status === 409).body.error.code, 'DUPLICATE');
      assert.equal((await counts(business)).products, 2);
    });

    it('candado tomado por otra importación del negocio: 409 LOCK_CONFLICT; otro negocio no espera', async () => {
      const business = await createBusiness();
      const other = await createBusiness();
      const holder = await pool.getConnection();
      try {
        const [[got]] = await holder.query('SELECT GET_LOCK(?, 0) AS ok', [`movi:import:${business.id}`]);
        assert.equal(Number(got.ok), 1);
        assert.equal((await confirm(other, [row(2, 'Gorra')])).status, 201);
        const res = await confirm(business, [row(2, 'Gorra')]);
        assert.equal(res.status, 409, JSON.stringify(res.body));
        assert.equal(res.body.error.code, 'LOCK_CONFLICT');
        assert.equal((await counts(business)).products, 0);
      } finally {
        await holder.query('SELECT RELEASE_LOCK(?)', [`movi:import:${business.id}`]);
        holder.release();
      }
    });

    it('aislamiento: no ve ni usa productos, categorías ni atributos de otro negocio', async () => {
      const mine = await createBusiness();
      const other = await createBusiness();
      await createProduct(other);
      await pool.query('INSERT INTO categories (business_id, name) VALUES (?, ?)', [other.id, 'Ajena']);
      await pool.query('INSERT INTO attributes (business_id, name) VALUES (?, ?)', [other.id, 'Secreto']);
      const otherBefore = await counts(other);

      const wrong = await preview(mine, [row(2, 'Remera', { categoria: 'Ajena' })]);
      assert.deepEqual(wrong.body.summary.newCategories, [{ name: 'Ajena', products: 1 }]);
      const rejected = await confirm(mine, [row(2, 'Remera', { categoria: 'Ajena' })]);
      assert.deepEqual(rejected.body.error.details.map((e) => e.code), ['INVALID_CATEGORY']);
      const res = await confirm(mine, [row(2, 'Remera', { attributes: { Secreto: 'x', Talle: 'S' } })]);
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(res.body.summary.newAttributes, ['Secreto']);
      assert.deepEqual(await counts(other), otherBefore);
      assert.ok(!(await rawResponse(mine.admin, TEMPLATE)).text.includes('Ajena'));
    });

    it('se deshace anulando la compra y después el alta, y se puede volver a importar', async () => {
      const business = await createBusiness();
      const rows = [row(2, 'Gorra', { stock: '4' })];
      assert.equal((await confirm(business, rows)).status, 201);
      const [alta, buy] = await movements(business);
      assert.equal((await voidMovement(business.admin, alta.id)).body.error.code, 'PRODUCT_IN_USE');
      assert.equal((await voidMovement(business.admin, buy.id)).status, 200);
      assert.equal((await voidMovement(business.admin, alta.id)).status, 200);
      assert.equal((await confirm(business, rows)).status, 201);
    });

    it('1000 filas (1000 productos) entran en una transacción', async (t) => {
      const business = await createBusiness();
      const rows = Array.from({ length: 1000 }, (_, i) =>
        row(i + 2, `Producto ${i}`, { attributes: { Talle: 'S', Color: `C${i % 20}` }, stock: '2' }));
      const start = performance.now();
      const res = await confirm(business, rows);
      const elapsed = Math.round(performance.now() - start);
      assert.equal(res.status, 201, JSON.stringify(res.body).slice(0, 300));
      t.diagnostic(`1000 filas confirmadas en ${elapsed} ms`);
      assert.ok(elapsed < 30_000, `tardó ${elapsed} ms`);
      const n = await counts(business);
      assert.deepEqual([n.products, n.movements, n.movement_items], [1000, 1001, 1000]);
    });
  });
});
