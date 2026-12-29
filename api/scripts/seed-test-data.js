// Datos de prueba para probar Productos (y lo que cuelga de ellos) a mano.
//
//   node scripts/seed-test-data.js [--business-slug demo-productos] [--password <pass>] [--reset]
//
// - SOLO corre contra una base local cuyo nombre termina en "_test". En cualquier otro caso se niega.
// - Solo toca el negocio indicado. --reset borra primero todo lo de ESE negocio (nada de otros).
// - Los datos pasan por los services reales: respetan las mismas reglas que la API.
// - Contraseña: --password, o la variable SEED_PASSWORD, o se genera una y se guarda en
//   .env.seed-credentials (ignorado por git). No se imprime.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Primero se carga la configuración y se verifica la base; recién después se importa lo demás.
const { env } = await import('../src/config/env.js');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
if (!env.DB_NAME.endsWith('_test') || !LOCAL_HOSTS.has(env.DB_HOST)) {
  console.error('Me niego a correr: esto solo se ejecuta contra una base local cuyo nombre termina en "_test".');
  process.exit(1);
}

const { pool, closePool } = await import('../src/config/db.js');
const { ROLES } = await import('../src/constants/enums.js');
const { hashPassword } = await import('../src/services/auth-service.js');
const businessesRepository = await import('../src/repositories/businesses-repository.js');
const usersRepository = await import('../src/repositories/users-repository.js');
const productsService = await import('../src/services/products-service.js');
const movementsService = await import('../src/services/movements-service.js');
const salesService = await import('../src/services/sales-service.js');
const returnsService = await import('../src/services/returns-service.js');
const categoriesService = await import('../src/services/categories-service.js');
const { createProductSchema, updateProductSchema } = await import('../src/validators/products-validator.js');
const { createSaleSchema } = await import('../src/validators/sales-validator.js');
const { createReturnSchema } = await import('../src/validators/returns-validator.js');
const { stockInSchema, stockOutSchema } = await import('../src/validators/movements-validator.js');

function parseArgs(argv) {
  const args = { reset: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--reset') args.reset = true;
    else if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const slug = args['business-slug'] ?? 'demo-productos';
const businessName = args['business-name'] ?? 'Negocio de prueba';
const adminEmail = `admin@${slug}.test`;
const sellerEmail = `vendedor@${slug}.test`;

// Tablas con business_id, de las hijas a las padres.
const TABLES = [
  'business_settings',
  'sale_payments',
  'sales',
  'purchase_payments',
  'purchase_extra_costs',
  'purchases',
  'movement_items',
  'movements',
  'variant_values',
  'variants',
  'products',
  'attribute_values',
  'attributes',
  'categories',
];

async function resetBusiness(businessId) {
  const conn = await pool.getConnection();
  try {
    // movements se referencia a sí misma: se borra con las FK suspendidas en esta conexión.
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of TABLES) {
      await conn.query(`DELETE FROM ${table} WHERE business_id = ?`, [businessId]);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

async function ensureUser(businessId, { email, name, role, passwordHash }) {
  let user = await usersRepository.findByEmail(email);
  if (!user) {
    const id = await usersRepository.create({ email, passwordHash, name });
    user = { id, email, name };
  } else {
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, user.id]);
  }
  await usersRepository.addMembership(user.id, businessId, role);
  return user;
}

const CATEGORIES = ['Remeras', 'Buzos', 'Pantalones', 'Accesorios', 'Calzado'];

async function main() {
  const password = args.password ?? process.env.SEED_PASSWORD ?? randomBytes(9).toString('base64url');
  if (password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres');

  let business = await businessesRepository.findBySlug(slug);
  if (business && !args.reset) {
    console.error(`El negocio "${slug}" ya existe. Usá --reset para borrar sus datos y volver a cargarlos.`);
    process.exit(1);
  }
  if (!business) {
    const id = await businessesRepository.create({ slug, name: businessName });
    business = { id, slug, name: businessName };
  } else {
    await resetBusiness(business.id);
  }

  const passwordHash = await hashPassword(password);
  const admin = await ensureUser(business.id, { email: adminEmail, name: 'Admin de prueba', role: ROLES.ADMIN, passwordHash });
  const seller = await ensureUser(business.id, { email: sellerEmail, name: 'Vendedor de prueba', role: ROLES.SELLER, passwordHash });

  if (!args.password && !process.env.SEED_PASSWORD) {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env.seed-credentials');
    writeFileSync(file, `SEED_BUSINESS_SLUG=${slug}\nSEED_ADMIN_EMAIL=${adminEmail}\nSEED_SELLER_EMAIL=${sellerEmail}\nSEED_PASSWORD=${password}\n`, {
      mode: 0o600,
    });
    console.log('Contraseña generada y guardada en api/.env.seed-credentials (ignorado por git).');
  }

  const B = business.id;
  const categoryId = {};
  for (const name of CATEGORIES) categoryId[name] = (await categoriesService.create(B, name)).id;

  // El alta nace sin stock. `stock` (en el orden de las variantes) entra con un ingreso del admin.
  const make = async (name, category, attributes, variants, stock) => {
    const product = await productsService.create(
      B,
      admin.id,
      createProductSchema.parse({ name, categoryId: categoryId[category], attributes, variants }),
    );
    const items = product.variants
      .map((variant, i) => ({ variantId: variant.id, quantity: stock[i], unitCost: variants[i].cost }))
      .filter((item) => item.quantity > 0);
    if (items.length > 0) {
      await movementsService.stockIn(B, admin.id, stockInSchema.parse({ reason: 'Stock inicial', items }));
    }
    return product;
  };

  // 1. Una sola unidad en total: variante única con stock 1.
  const unica = await make('Campera de cuero (pieza única)', 'Accesorios', [], [{ values: {}, price: 189900, cost: 113940 }], [1]);
  // 2. Sin stock: todas las variantes en 0.
  const sinStock = await make(
    'Buzo canguro sin stock',
    'Buzos',
    [{ name: 'Talle', values: ['S', 'M'] }],
    [{ values: { Talle: 'S' }, price: 34900, cost: 20940 }, { values: { Talle: 'M' }, price: 34900, cost: 20940 }],
    [0, 0],
  );
  // 3. Una variante agotada y otra disponible.
  const mixto = await make(
    'Remera básica (S agotado)',
    'Remeras',
    [{ name: 'Talle', values: ['S', 'M'] }],
    [{ values: { Talle: 'S' }, price: 12900, cost: 7740 }, { values: { Talle: 'M' }, price: 12900, cost: 7740 }],
    [0, 5],
  );
  // 4. Más de 20 variantes: 8 talles x 3 colores = 24, con stock variado (algunas en 0).
  const talles = ['34', '36', '38', '40', '42', '44', '46', '48'];
  const colores = ['Negro', 'Azul', 'Gris'];
  const muchas = await make(
    'Jean clásico (24 variantes)',
    'Pantalones',
    [{ name: 'Talle', values: talles }, { name: 'Color', values: colores }],
    talles.flatMap((t, i) => colores.map((c, j) => ({ values: { Talle: t, Color: c }, price: 38900, cost: 23340 }))),
    talles.flatMap((t, i) => colores.map((c, j) => ((i * 3 + j) % 4 === 0 ? 0 : ((i + j) % 7) + 1))),
  );
  // 5. Precios distintos por variante, con tildes y mayúsculas para probar la búsqueda.
  const camperas = await make(
    'Campera ÁRTICA impermeable',
    'Buzos',
    [{ name: 'Color', values: ['Rojo', 'Verde'] }],
    [{ values: { Color: 'Rojo' }, price: 79900, cost: 47940 }, { values: { Color: 'Verde' }, price: 89900, cost: 53940 }],
    [3, 2],
  );
  // 6. Un producto común, con nombre con % para probar la búsqueda literal.
  await make('Remera oferta 50%', 'Remeras', [{ name: 'Talle', values: ['M', 'L'] }], [
    { values: { Talle: 'M' }, price: 9900, cost: 5940 },
    { values: { Talle: 'L' }, price: 9900, cost: 5940 },
  ], [6, 6]);

  // 45 productos simples para probar la paginación.
  for (let n = 1; n <= 45; n += 1) {
    const label = String(n).padStart(2, '0');
    await make(`Producto de paginación ${label}`, CATEGORIES[n % CATEGORIES.length], [], [{ values: {}, price: 5000 + n * 100, cost: (5000 + n * 100) * 0.6 }], [n % 9 === 0 ? 0 : n]);
  }

  // Historial: ingreso, egreso, edición, venta, devolución.
  const mixtoM = mixto.variants.find((v) => v.values[0]?.value === 'M');
  await movementsService.stockIn(B, admin.id, stockInSchema.parse({ reason: 'Reposición', items: [{ variantId: mixtoM.id, quantity: 4, unitCost: 7740 }] }));
  await movementsService.stockOut(B, admin.id, stockOutSchema.parse({ reason: 'Rotura', items: [{ variantId: mixtoM.id, quantity: 1 }] }));
  await productsService.update(B, admin.id, camperas.id, updateProductSchema.parse({
    reason: 'Aumento de proveedor',
    name: 'Campera ÁRTICA impermeable',
    categoryId: categoryId.Accesorios,
    variants: { update: [{ id: camperas.variants[0].id, price: 82900, stockAdjustment: 1 }] },
  }));

  const sale = await salesService.create(B, seller.id, createSaleSchema.parse({
    items: [{ variantId: mixtoM.id, quantity: 2 }, { variantId: camperas.variants[1].id, quantity: 1 }],
    payments: [{ method: 'cash', amount: 115700 }],
    delivered: true,
    customerName: 'Cliente de prueba',
    customerPhone: '+54 9 261 555-0100',
  }));
  await returnsService.createReturn(B, admin.id, sale.id, createReturnSchema.parse({
    reason: 'Talle equivocado',
    items: [{ variantId: mixtoM.id, quantity: 1, damaged: false }],
    resolution: 'refund',
    refundMethod: 'cash',
  }));
  // Una venta pendiente de cobro, para las pantallas de movimientos.
  await salesService.create(B, seller.id, createSaleSchema.parse({
    items: [{ variantId: muchas.variants[1].id, quantity: 1 }],
    payments: [],
    delivered: false,
    customerName: 'Cliente pendiente',
    customerPhone: '+54 9 261 555-0101',
  }));

  console.log(`Negocio "${slug}" listo: 1 admin (${adminEmail}), 1 vendedor (${sellerEmail}).`);
  console.log(`Productos de interés: una unidad (#${unica.id}), sin stock (#${sinStock.id}), variante agotada y otra disponible (#${mixto.id}), 24 variantes (#${muchas.id}), precios distintos (#${camperas.id}).`);
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await closePool();
}
