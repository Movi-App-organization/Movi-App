import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, startServer, stopServer, createBusiness, request, rawRequest } from './helpers.js';

const PATH = '/business-settings';
const ZEROS = { lowStockThreshold: 0, suggestedMarkup: 0 };
const VALID = { lowStockThreshold: 3, suggestedMarkup: 60 };

describe('GET y PUT /business-settings', () => {
  before(startServer);
  after(stopServer);

  it('sin fila devuelve ceros', async () => {
    const business = await createBusiness();
    const res = await request(business.admin, 'GET', PATH);
    assert.deepEqual([res.status, res.body], [200, ZEROS]);
  });

  it('el primer PUT crea la fila y el segundo la actualiza sin duplicar', async () => {
    const business = await createBusiness();
    assert.deepEqual((await request(business.admin, 'PUT', PATH, VALID)).body, VALID);
    const next = { lowStockThreshold: 0, suggestedMarkup: 999 };
    assert.deepEqual((await request(business.admin, 'PUT', PATH, next)).body, next);
    assert.deepEqual((await request(business.admin, 'GET', PATH)).body, next);
    const [rows] = await pool.query('SELECT COUNT(*) AS n FROM business_settings WHERE business_id = ?', [business.id]);
    assert.equal(Number(rows[0].n), 1);
  });

  it('400 con valores fuera de rango, decimales, texto, campos faltantes o de más', async () => {
    const business = await createBusiness();
    const bad = [-1, 1000, 1.5, '3'].flatMap((value) => [
      { ...VALID, lowStockThreshold: value },
      { ...VALID, suggestedMarkup: value },
    ]);
    bad.push({ lowStockThreshold: 3 }, { suggestedMarkup: 60 }, { ...VALID, extra: 1 });
    for (const body of bad) {
      const res = await request(business.admin, 'PUT', PATH, body);
      assert.deepEqual([res.status, res.body.error?.code], [400, 'VALIDATION_ERROR'], JSON.stringify(body));
    }
    assert.deepEqual((await request(business.admin, 'GET', PATH)).body, ZEROS);
  });

  it('el vendedor recibe 403 y sin token 401', async () => {
    const business = await createBusiness();
    assert.equal((await request(business.seller, 'GET', PATH)).status, 403);
    assert.equal((await request(business.seller, 'PUT', PATH, VALID)).status, 403);
    assert.equal((await rawRequest('GET', PATH)).status, 401);
    assert.equal((await rawRequest('PUT', PATH, VALID)).status, 401);
  });

  it('guardar en un negocio no cambia otro', async () => {
    const a = await createBusiness();
    const b = await createBusiness();
    await request(a.admin, 'PUT', PATH, VALID);
    assert.deepEqual((await request(b.admin, 'GET', PATH)).body, ZEROS);
  });
});
