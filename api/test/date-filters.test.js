import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, createBusiness, request } from './helpers.js';

const PATHS = ['/movements', '/movements/trash', '/sales'];

describe('filtros from y to', () => {
  before(startServer);
  after(stopServer);

  it('una fecha que no existe responde 400, en el historial, la papelera y las ventas', async () => {
    const business = await createBusiness();

    for (const path of PATHS) {
      for (const param of ['from', 'to']) {
        for (const date of ['2026-13-45', '2026-02-31', '2026-02-29', '2026-04-31', '2026-00-10', '2026-01-00']) {
          const res = await request(business.admin, 'GET', `${path}?${param}=${date}`);
          assert.equal(res.status, 400, `${path}?${param}=${date}: ${JSON.stringify(res.body)}`);
          assert.equal(res.body.error.code, 'VALIDATION_ERROR');
          assert.equal(res.body.error.details[0].path, param);
          assert.equal(res.body.error.details[0].message, `${param} no es una fecha válida`);
        }
      }
    }
  });

  it('fechas reales siguen funcionando, incluido el 29 de febrero de un año bisiesto', async () => {
    const business = await createBusiness();

    for (const path of PATHS) {
      for (const query of ['from=2028-02-29&to=2028-03-01', 'from=2026-12-31', 'to=2026-01-01']) {
        const res = await request(business.admin, 'GET', `${path}?${query}`);
        assert.equal(res.status, 200, `${path}?${query}: ${JSON.stringify(res.body)}`);
      }
    }
  });

  it('el formato incorrecto y el rango invertido siguen siendo 400', async () => {
    const business = await createBusiness();
    assert.equal((await request(business.admin, 'GET', '/movements?from=26-12-2026')).status, 400);
    assert.equal((await request(business.admin, 'GET', '/movements?from=2026-12-02&to=2026-12-01')).status, 400);
  });
});
