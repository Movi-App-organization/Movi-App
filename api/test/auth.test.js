import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, pool, createBusiness, createProduct, createLoginUser, rawRequest, request, signToken } from './helpers.js';

const login = (email, password, businessSlug) => rawRequest('POST', '/auth/login', { email, password, businessSlug });

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code, JSON.stringify(res.body));
  return res.body.error;
}

describe('auth', () => {
  before(startServer);
  after(stopServer);

  it('login de admin y de vendedor: contrato intacto y token con negocio y rol', async () => {
    const business = await createBusiness();
    for (const role of ['admin', 'seller']) {
      const user = await createLoginUser({ memberships: [{ business, role }], name: `Persona ${role}` });
      const res = await login(user.email, user.password, business.slug);

      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(Object.keys(res.body).sort(), ['business', 'expiresIn', 'role', 'token', 'user']);
      assert.equal(res.body.role, role);
      assert.equal(typeof res.body.expiresIn, 'string');
      assert.deepEqual(res.body.user, { id: user.id, name: `Persona ${role}`, email: user.email });
      assert.deepEqual(res.body.business, { id: business.id, slug: business.slug, name: business.slug });

      const payload = JSON.parse(Buffer.from(res.body.token.split('.')[1], 'base64url'));
      assert.equal(payload.sub, user.id);
      assert.equal(payload.businessId, business.id);
      assert.equal(payload.role, role);
    }
  });

  it('contraseña errónea, email o negocio inexistentes: el mismo 401', async () => {
    const business = await createBusiness();
    const user = await createLoginUser({ memberships: [{ business, role: 'admin' }] });

    const results = [
      await login(user.email, 'otra-contraseña-1234', business.slug),
      await login('nadie@test.local', user.password, business.slug),
      await login(user.email, user.password, 'no-existe-este-slug'),
    ];
    for (const res of results) assertError(res, 401, 'INVALID_CREDENTIALS');
    assert.equal(new Set(results.map((r) => r.body.error.message)).size, 1);
  });

  it('usuario inactivo: no puede iniciar sesión, y si se da de baja con un token vivo, /auth/me responde 401', async () => {
    const business = await createBusiness();
    const inactive = await createLoginUser({ memberships: [{ business, role: 'admin' }], active: false });
    assertError(await login(inactive.email, inactive.password, business.slug), 401, 'INVALID_CREDENTIALS');

    const user = await createLoginUser({ memberships: [{ business, role: 'admin' }] });
    const session = await login(user.email, user.password, business.slug);
    assert.equal((await rawRequest('GET', '/auth/me', undefined, session.body.token)).status, 200);

    await pool.query('UPDATE users SET active = FALSE WHERE id = ?', [user.id]);
    assertError(await rawRequest('GET', '/auth/me', undefined, session.body.token), 401, 'UNAUTHORIZED');
  });

  it('usuario sin membresía en ese negocio: 401', async () => {
    const [a, b] = [await createBusiness(), await createBusiness()];
    const user = await createLoginUser({ memberships: [{ business: a, role: 'admin' }] });
    assertError(await login(user.email, user.password, b.slug), 401, 'INVALID_CREDENTIALS');
  });

  it('usuario en dos negocios con roles distintos: cada login trae su negocio y su rol', async () => {
    const [a, b] = [await createBusiness(), await createBusiness()];
    const user = await createLoginUser({
      memberships: [
        { business: a, role: 'admin' },
        { business: b, role: 'seller' },
      ],
    });

    const inA = await login(user.email, user.password, a.slug);
    const inB = await login(user.email, user.password, b.slug);
    assert.deepEqual([inA.body.role, inA.body.business.id], ['admin', a.id]);
    assert.deepEqual([inB.body.role, inB.body.business.id], ['seller', b.id]);

    const meA = await rawRequest('GET', '/auth/me', undefined, inA.body.token);
    const meB = await rawRequest('GET', '/auth/me', undefined, inB.body.token);
    assert.deepEqual([meA.body.role, meA.body.business.slug], ['admin', a.slug]);
    assert.deepEqual([meB.body.role, meB.body.business.slug], ['seller', b.slug]);

    // Cada token ve solo su negocio: el producto de A no existe para el token de B.
    const product = await createProduct(a);
    assert.equal((await rawRequest('GET', `/products/${product.id}`, undefined, inA.body.token)).status, 200);
    assertError(await rawRequest('GET', `/products/${product.id}`, undefined, inB.body.token), 404, 'NOT_FOUND');

    // Y el rol del vendedor se respeta en B: no puede egresar stock.
    const out = await rawRequest('POST', '/movements/stock-out', { reason: 'Rotura', items: [{ variantId: 1, quantity: 1 }] }, inB.body.token);
    assertError(out, 403, 'FORBIDDEN');
  });

  it('/auth/me: sin token, token vencido, inválido y firmado con otro secreto', async () => {
    const business = await createBusiness();
    const claims = { sub: business.admin.id, businessId: business.id, role: 'admin' };

    assertError(await rawRequest('GET', '/auth/me'), 401, 'UNAUTHORIZED');
    assertError(await rawRequest('GET', '/auth/me', undefined, signToken({ ...claims, exp: Math.floor(Date.now() / 1000) - 60 }, {})), 401, 'TOKEN_EXPIRED');
    assertError(await rawRequest('GET', '/auth/me', undefined, 'esto.no.es-un-token'), 401, 'INVALID_TOKEN');
    assertError(await rawRequest('GET', '/auth/me', undefined, signToken(claims, { expiresIn: '1h' }, 'otro-secreto-que-no-es-el-de-la-api-0000')), 401, 'INVALID_TOKEN');

    const ok = await rawRequest('GET', '/auth/me', undefined, business.admin.token);
    assert.equal(ok.status, 200);
    assert.deepEqual(Object.keys(ok.body).sort(), ['business', 'role', 'user']);
  });

  it('el rol sale de la base, no del token: cambiarlo o quitar la membresía tiene efecto inmediato', async () => {
    const business = await createBusiness();
    const user = await createLoginUser({ memberships: [{ business, role: 'admin' }] });
    const session = await login(user.email, user.password, business.slug);
    const stockOut = (token) =>
      rawRequest('POST', '/movements/stock-out', { reason: 'Rotura', items: [{ variantId: 1, quantity: 1 }] }, token);

    // Con rol admin pasa el control de rol (después falla por la variante, no por permisos).
    assert.notEqual((await stockOut(session.body.token)).status, 403);

    await pool.query('UPDATE user_businesses SET role = ? WHERE user_id = ? AND business_id = ?', ['seller', user.id, business.id]);
    assertError(await stockOut(session.body.token), 403, 'FORBIDDEN');
    assert.equal((await rawRequest('GET', '/auth/me', undefined, session.body.token)).body.role, 'seller');

    await pool.query('DELETE FROM user_businesses WHERE user_id = ? AND business_id = ?', [user.id, business.id]);
    assertError(await rawRequest('GET', '/auth/me', undefined, session.body.token), 401, 'UNAUTHORIZED');
  });

  it('login con datos mal formados: 400 con mensajes en español', async () => {
    const res = await rawRequest('POST', '/auth/login', { email: 'no-es-un-email', password: 'corta', businessSlug: 'Slug Inválido' });
    const error = assertError(res, 400, 'VALIDATION_ERROR');
    assert.deepEqual(error.details.map((d) => d.path).sort(), ['businessSlug', 'email', 'password']);
    assert.doesNotMatch(JSON.stringify(error.details), /Invalid|expected|Too small/);
  });
});
