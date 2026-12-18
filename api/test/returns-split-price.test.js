import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  startServer,
  stopServer,
  createBusiness,
  createProduct,
  getProduct,
  createSale,
  getSale,
  request,
  voidMovement,
  restoreMovement,
} from './helpers.js';

// Cambio por la MISMA variante: hasta la cantidad devuelta se usa el precio de lista de la venta original;
// las unidades de más y las otras variantes van al precio de hoy. La línea se parte en dos (una por precio).
const doReturn = (user, saleId, body) => request(user, 'POST', `/sales/${saleId}/returns`, body);
const stocks = async (business, product) => (await getProduct(business, product.id)).variants.map((v) => v.stock);
const cash = (amount) => [{ method: 'cash', amount }];
const setPrice = (variantId, price) => pool.query('UPDATE variants SET price = ? WHERE id = ?', [price, variantId]);
const exchange = (variantId, quantity, { quantityReturned = 1, keep, payments = [] } = {}) => ({
  reason: 'Prefiere otro modelo',
  items: [{ variantId, quantity: quantityReturned, damaged: false }],
  resolution: 'exchange',
  refundMethod: 'cash',
  exchange: { items: [{ variantId, quantity }], payments, ...(keep === undefined ? {} : { applyOriginalDiscount: keep }) },
});
const lines = async (business, saleId) =>
  (await getSale(business, saleId)).items.map((i) => [i.variantId, i.quantity, i.unitPrice, i.returnedQuantity]);

describe('cambios: precio de la venta original para la misma variante', () => {
  before(startServer);
  after(stopServer);

  async function oneUnit16990() {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [variant] = product.variants;
    await setPrice(variant.id, 16990);
    const sale = await createSale(business, [{ variantId: variant.id, quantity: 1 }], {
      discount: '1647.00',
      payments: cash('15343.00'),
    });
    await setPrice(variant.id, 17000); // sube el precio de hoy
    return { business, product, variant, sale };
  }

  it('caso de verificación: vendida a $16.990 (crédito $15.343), hoy $17.000, misma variante con descuento → neto $15.343, cobrar $0', async () => {
    const { business, variant, sale } = await oneUnit16990();
    const res = await doReturn(business.admin, sale.id, exchange(variant.id, 1, { keep: true }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.credit, res.body.replacementNet, res.body.charged, res.body.refunded], ['15343.00', '15343.00', '0.00', '0.00']);
    assert.deepEqual(await lines(business, res.body.exchangeSale.id), [[variant.id, 1, '16990.00', 0]]);
  });

  it('sin conservar el descuento: reemplazo a $16.990, cobra solo lo que se descontó de la venta', async () => {
    const { business, variant, sale } = await oneUnit16990();
    const res = await doReturn(business.admin, sale.id, exchange(variant.id, 1, { keep: false, payments: cash('1647.00') }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.replacementNet, res.body.charged], ['16990.00', '1647.00']);
  });

  it('si el precio de hoy bajó, igual se usa el de la venta', async () => {
    const { business, variant, sale } = await oneUnit16990();
    await setPrice(variant.id, 15000);
    const res = await doReturn(business.admin, sale.id, exchange(variant.id, 1, { keep: true }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.replacementNet, res.body.charged], ['15343.00', '0.00']);
    assert.deepEqual(await lines(business, res.body.exchangeSale.id), [[variant.id, 1, '16990.00', 0]]);
  });

  it('otra variante: precio de hoy', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [first, second] = product.variants;
    await setPrice(first.id, 100);
    const sale = await createSale(business, [{ variantId: first.id, quantity: 1 }], { payments: cash('100.00') });
    await setPrice(first.id, 120);
    await setPrice(second.id, 130);
    const res = await doReturn(business.admin, sale.id, {
      ...exchange(second.id, 1, { payments: cash('30.00') }),
      items: [{ variantId: first.id, quantity: 1, damaged: false }],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(await lines(business, res.body.exchangeSale.id), [[second.id, 1, '130.00', 0]]);
  });

  describe('reemplazo con más unidades de las devueltas (línea partida)', () => {
    // Venta: 2 × $100 (total $200). Hoy $120. Devuelve 1 y se lleva 3 de la misma variante:
    // 1 a $100 (venta original) + 2 a $120 (hoy) = $340. Crédito $100, sin conservar → cobra $240.
    async function split() {
      const business = await createBusiness();
      const product = await createProduct(business);
      const [variant] = product.variants;
      await setPrice(variant.id, 100);
      const sale = await createSale(business, [{ variantId: variant.id, quantity: 2 }], { payments: cash('200.00') });
      await setPrice(variant.id, 120);
      const before = await stocks(business, product);
      const res = await doReturn(business.admin, sale.id, exchange(variant.id, 3, { keep: false, payments: cash('240.00') }));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      return { business, product, variant, sale, res, before };
    }

    it('guarda dos líneas de la misma variante, cada una con su precio', async () => {
      const { business, variant, res } = await split();
      assert.deepEqual([res.body.credit, res.body.replacementNet, res.body.charged], ['100.00', '340.00', '240.00']);
      assert.deepEqual(await lines(business, res.body.exchangeSale.id), [
        [variant.id, 1, '100.00', 0],
        [variant.id, 2, '120.00', 0],
      ]);
    });

    it('una devolución sobre la venta partida suma lo vendido por variante y reparte el crédito por línea', async () => {
      const { business, variant, res } = await split();
      const saleId = res.body.exchangeSale.id;
      const refund = (quantity) =>
        doReturn(business.admin, saleId, {
          reason: 'No le gustó',
          items: [{ variantId: variant.id, quantity, damaged: false }],
          resolution: 'refund',
          refundMethod: 'cash',
        });

      // Venta de $240 sobre subtotal $340: crédito por unidad = piso(100×240/340) = 70 (línea 1) y
      // piso(240×240/(2×340)) = 84 (línea 2).
      const tooMany = await refund(4);
      assert.equal(tooMany.status, 400, JSON.stringify(tooMany.body));
      assert.equal(tooMany.body.error.code, 'RETURN_EXCEEDS_SOLD');
      assert.deepEqual([tooMany.body.error.details[0].sold, tooMany.body.error.details[0].returned], [3, 0]);

      const first = await refund(2); // 1 de la línea 1 + 1 de la línea 2
      assert.equal(first.status, 201, JSON.stringify(first.body));
      assert.equal(first.body.credit, '154.00');
      assert.deepEqual(await lines(business, saleId), [
        [variant.id, 1, '100.00', 1],
        [variant.id, 2, '120.00', 1],
      ]);

      const second = await refund(1); // la última, de la línea 2
      assert.equal(second.status, 201, JSON.stringify(second.body));
      assert.equal(second.body.credit, '84.00');

      const none = await refund(1);
      assert.equal(none.status, 400, JSON.stringify(none.body));
      assert.deepEqual([none.body.error.details[0].sold, none.body.error.details[0].returned], [3, 3]);
    });

    it('anular y recuperar el cambio con la línea partida deja el stock como estaba', async () => {
      const { business, product, res, before } = await split();
      const after = await stocks(business, product);
      assert.deepEqual(after, [before[0] - 2, before[1]]); // +1 devuelta, −3 reemplazo

      const voided = await voidMovement(business.admin, res.body.id);
      assert.equal(voided.status, 200, JSON.stringify(voided.body));
      assert.deepEqual(await stocks(business, product), [before[0], before[1]]);

      const restored = await restoreMovement(business.admin, res.body.id);
      assert.equal(restored.status, 200, JSON.stringify(restored.body));
      assert.deepEqual(await stocks(business, product), after);
    });

    it('anular y recuperar la devolución sobre la venta partida valida contra lo ya devuelto', async () => {
      const { business, product, variant, res } = await split();
      const saleId = res.body.exchangeSale.id;
      const refund = await doReturn(business.admin, saleId, {
        reason: 'No le gustó',
        items: [{ variantId: variant.id, quantity: 3, damaged: false }],
        resolution: 'refund',
        refundMethod: 'cash',
      });
      assert.equal(refund.status, 201, JSON.stringify(refund.body));
      const afterRefund = await stocks(business, product);

      const voided = await voidMovement(business.admin, refund.body.id);
      assert.equal(voided.status, 200, JSON.stringify(voided.body));
      assert.deepEqual(await stocks(business, product), afterRefund.map((s, i) => (i === 0 ? s - 3 : s)));
      assert.deepEqual(await lines(business, saleId), [
        [variant.id, 1, '100.00', 0],
        [variant.id, 2, '120.00', 0],
      ]);

      const restored = await restoreMovement(business.admin, refund.body.id);
      assert.equal(restored.status, 200, JSON.stringify(restored.body));
      assert.deepEqual(await stocks(business, product), afterRefund);
    });
  });

  it('POST /sales sigue tomando siempre el precio de la base', async () => {
    const business = await createBusiness();
    const product = await createProduct(business);
    const [variant] = product.variants;
    await setPrice(variant.id, 150);
    const res = await request(business.admin, 'POST', '/sales', {
      items: [{ variantId: variant.id, quantity: 1, unitPrice: '1.00' }],
      payments: cash('150.00'),
      delivered: true,
      priceOverrides: { [variant.id]: [{ cents: 100, quantity: 1 }] },
    });
    assert.ok([201, 400].includes(res.status), JSON.stringify(res.body));
    if (res.status === 201) assert.deepEqual(await lines(business, res.body.id), [[variant.id, 1, '150.00', 0]]);
  });
});
