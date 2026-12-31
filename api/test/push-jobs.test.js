import assert from 'node:assert/strict';
import { before, after, mock, test } from 'node:test';
import { mockPush, sent, subscription } from './push-env.js';
import { startServer, stopServer, createBusiness, createProduct, createSale, stockMovement, forceVoidSale, request, pool } from './helpers.js';

const { runDailySalesJob } = await import('../src/jobs/daily-sales-job.js');
const { runDailyDebtsJob } = await import('../src/jobs/daily-debts-job.js');
const { startJobs } = await import('../src/jobs/index.js');
const { businessDay } = await import('../src/services/dashboard-service.js');
const { afterCommitSettled } = await import('../src/config/db.js');

before(startServer);
after(stopServer);

// Hora del negocio (-03:00) del día de hoy.
const at = (time) => new Date(`${businessDay(new Date())}T${time}:00-03:00`);

async function setup({ subscribed = true } = {}) {
  const business = await createBusiness();
  const sub = subscription();
  if (subscribed) await request(business.admin, 'POST', '/push/subscribe', sub);
  const product = await createProduct(business);
  return { business, sub, s: product.variants[0].id };
}

const paid = (amount) => ({ payments: [{ method: 'cash', amount }] });

// Los jobs recorren todos los negocios de la base: se miran solo los envíos de este.
async function run(job, now, sub) {
  await afterCommitSettled();
  mockPush();
  await job(now);
  return sent.filter((message) => message.endpoint === sub.endpoint).map(({ title, body }) => ({ title, body }));
}

const log = async (businessId, kind) => {
  const [rows] = await pool.query('SELECT sent_count FROM push_log WHERE business_id = ? AND kind = ?', [businessId, kind]);
  return rows.map((row) => row.sent_count);
};

const salesMessage = (business, body) => ({ title: `${business.slug}: ventas de hoy`, body });
const debtsMessage = (business, body) => ({ title: `${business.slug}: deudas`, body });

test('día con ventas: suma solo lo finalizado, como Inicio', async () => {
  const { business, sub, s } = await setup();
  await createSale(business, [{ variantId: s, quantity: 2 }], paid('200'));
  await createSale(business, [{ variantId: s, quantity: 1 }]); // sin cobrar
  await createSale(business, [{ variantId: s, quantity: 1 }], { ...paid('100'), delivered: false }); // sin entregar
  assert.deepEqual(await run(runDailySalesJob, at('21:00'), sub), [salesMessage(business, '1 venta por $200')]);
  assert.deepEqual(await log(business.id, 'daily_sales'), [1]);
});

test('los montos llevan separador de miles', async () => {
  const { business, sub, s } = await setup();
  await pool.query('UPDATE variants SET price = 1500 WHERE id = ?', [s]);
  await createSale(business, [{ variantId: s, quantity: 1 }], paid('1500'));
  assert.deepEqual(await run(runDailySalesJob, at('21:00'), sub), [salesMessage(business, '1 venta por $1.500')]);
});

test('día sin ventas ni deudas: no envía y se registra con sent_count 0', async () => {
  const { business, sub } = await setup();
  assert.deepEqual(await run(runDailySalesJob, at('21:00'), sub), []);
  assert.deepEqual(await run(runDailyDebtsJob, at('09:00'), sub), []);
  assert.deepEqual(await log(business.id, 'daily_sales'), [0]);
  assert.deepEqual(await log(business.id, 'daily_debts'), [0]);
});

test('no duplica si el tick corre dos veces, seguidas o a la vez', async () => {
  const { business, sub, s } = await setup();
  await createSale(business, [{ variantId: s, quantity: 1 }], paid('100'));
  await afterCommitSettled();
  mockPush();
  await Promise.all([runDailySalesJob(at('21:00')), runDailySalesJob(at('21:00'))]);
  await runDailySalesJob(at('21:05'));
  assert.equal(sent.filter((message) => message.endpoint === sub.endpoint).length, 1);
  assert.deepEqual(await log(business.id, 'daily_sales'), [1]);
});

test('no avisa ni registra antes de la hora', async () => {
  const { business, sub, s } = await setup();
  await createSale(business, [{ variantId: s, quantity: 1 }]);
  assert.deepEqual(await run(runDailyDebtsJob, at('08:59'), sub), []);
  assert.deepEqual(await run(runDailySalesJob, at('20:59'), sub), []);
  assert.deepEqual(await log(business.id, 'daily_debts'), []);
  assert.deepEqual(await log(business.id, 'daily_sales'), []);
});

test('avisa tarde si la API arrancó después de la hora', async () => {
  const { business, sub, s } = await setup();
  await createSale(business, [{ variantId: s, quantity: 1 }], paid('100'));
  await createSale(business, [{ variantId: s, quantity: 1 }]);
  assert.deepEqual(await run(runDailySalesJob, at('23:50'), sub), [salesMessage(business, '1 venta por $100')]);
  assert.deepEqual(await run(runDailyDebtsJob, at('23:50'), sub), [debtsMessage(business, 'Te deben $100 (1 venta)')]);
});

test('negocio sin admins suscriptos: se registra con sent_count 0', async () => {
  const { business, sub, s } = await setup({ subscribed: false });
  await createSale(business, [{ variantId: s, quantity: 1 }], paid('100'));
  assert.deepEqual(await run(runDailySalesJob, at('21:00'), sub), []);
  assert.deepEqual(await log(business.id, 'daily_sales'), [0]);
});

test('deudas: clientes (pendiente y parcial activas) y proveedores, por negocio', async () => {
  const { business, sub, s } = await setup();
  const other = await setup();
  await createSale(business, [{ variantId: s, quantity: 1 }]); // debe 100
  await createSale(business, [{ variantId: s, quantity: 1 }], paid('30')); // debe 70
  await createSale(business, [{ variantId: s, quantity: 1 }], { ...paid('100'), delivered: false }); // pagada sin entregar
  const voided = await createSale(business, [{ variantId: s, quantity: 1 }]);
  await forceVoidSale(business, voided.id);
  await createSale(other.business, [{ variantId: other.s, quantity: 1 }]);
  await stockMovement(business, 'stock-in', [{ variantId: s, quantity: 2 }]); // se debe 100 al proveedor
  assert.deepEqual(await run(runDailyDebtsJob, at('09:00'), sub), [
    debtsMessage(business, 'Te deben $170 (2 ventas) · Debés $100 (1 compra)'),
  ]);
});

test('startJobs corre lo pendiente al arrancar, sin esperar al primer tick', async () => {
  const { business, sub, s } = await setup();
  await createSale(business, [{ variantId: s, quantity: 1 }], paid('100'));
  await afterCommitSettled();
  mockPush();
  const now = at('23:00');
  mock.timers.enable({ apis: ['Date'], now });
  const stop = startJobs();
  try {
    // El de deudas corre después del de ventas y este negocio es el último: su fila marca el final.
    for (let i = 0; i < 200 && (await log(business.id, 'daily_debts')).length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } finally {
    await stop();
    mock.timers.reset();
  }
  assert.deepEqual(sent.filter((message) => message.endpoint === sub.endpoint).map(({ body }) => body), ['1 venta por $100']);
});
