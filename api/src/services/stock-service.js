import { pool } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as productsRepository from '../repositories/products-repository.js';
import * as salesRepository from '../repositories/sales-repository.js';
import { trackStockChange } from './low-stock-notifier.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { movementRef } from '../utils/refs.js';

function assertTxConn(conn) {
  if (conn === pool) {
    throw new Error('stock.service requiere una conexión de transacción, no el pool');
  }
}

async function lockVariants(conn, businessId, variantIds) {
  const placeholders = variantIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT id, stock FROM variants WHERE business_id = ? AND id IN (${placeholders}) ORDER BY id FOR UPDATE`,
    [businessId, ...variantIds],
  );

  const stockByVariant = new Map(rows.map((row) => [row.id, row.stock]));
  const missing = variantIds.filter((id) => !stockByVariant.has(id));
  if (missing.length > 0) {
    throw AppError.notFound('Variante no encontrada', 'NOT_FOUND', { variantIds: missing });
  }

  return stockByVariant;
}

// Único formato de INSUFFICIENT_STOCK en toda la API:
// details = [{ variantId, name, available, requested }], con name = "Producto · valores".
// `shortages` trae { variantId, available, requested }. Se usa con `throw await`.
export async function insufficientStockError(conn, businessId, shortages) {
  const names = await variantsRepository.findDisplayNames(
    shortages.map((shortage) => shortage.variantId),
    businessId,
    conn,
  );
  return AppError.conflict(
    'Stock insuficiente',
    'INSUFFICIENT_STOCK',
    shortages.map(({ variantId, available, requested }) => ({
      variantId,
      name: names.get(variantId) ?? `Variante ${variantId}`,
      available,
      requested,
    })),
  );
}

// `variants`: filas { id, productId } dadas de baja. Se usa con `throw await`.
export async function inactiveVariantsError(conn, businessId, variants, message) {
  const names = await variantsRepository.findDisplayNames(variants.map((v) => v.id), businessId, conn);
  return AppError.conflict(
    message,
    'VARIANT_INACTIVE',
    variants.map((v) => ({ variantId: v.id, productId: v.productId, name: names.get(v.id) })),
  );
}

export async function increase(conn, businessId, items) {
  assertTxConn(conn);
  if (items.length === 0) return [];

  const variantIds = [...new Set(items.map((item) => item.variantId))];
  const stockByVariant = await lockVariants(conn, businessId, variantIds);

  const results = [];
  for (const item of items) {
    const before = stockByVariant.get(item.variantId);
    const after = before + item.quantity;
    await conn.query('UPDATE variants SET stock = ? WHERE id = ? AND business_id = ?', [
      after,
      item.variantId,
      businessId,
    ]);
    stockByVariant.set(item.variantId, after);
    results.push({ variantId: item.variantId, before, after });
    trackStockChange(conn, businessId, item.variantId, before, after);
  }

  return results;
}

// `reserved` (solo ventas): Map variantId -> unidades encargadas por otros clientes, que no se pueden
// vender. Sin él (egreso, edición, entrega de un encargo) se controla contra el stock físico.
export async function decrease(conn, businessId, items, { reserved = new Map() } = {}) {
  assertTxConn(conn);
  if (items.length === 0) return [];

  // Una variante puede venir en varias filas: el control va por el total.
  const requested = new Map();
  for (const { variantId, quantity } of items) {
    requested.set(variantId, (requested.get(variantId) ?? 0) + quantity);
  }
  const stockByVariant = await lockVariants(conn, businessId, [...requested.keys()]);

  const insufficient = [];
  for (const [variantId, quantity] of requested) {
    const available = Math.max(0, stockByVariant.get(variantId) - (reserved.get(variantId) ?? 0));
    if (quantity > available) insufficient.push({ variantId, available, requested: quantity });
  }
  if (insufficient.length > 0) {
    throw await insufficientStockError(conn, businessId, insufficient);
  }

  const changes = [];
  for (const { variantId, quantity } of items) {
    const before = stockByVariant.get(variantId);
    const after = before - quantity;
    await conn.query('UPDATE variants SET stock = ? WHERE id = ? AND business_id = ?', [after, variantId, businessId]);
    stockByVariant.set(variantId, after);
    changes.push({ variantId, before, after });
    trackStockChange(conn, businessId, variantId, before, after);
  }
  return changes;
}

// Para deltas con signo sobre varias variantes (anulación de movimientos). Bloquea todas juntas
// y calcula el resultado sin escribir, así quien llama puede validar todo antes de aplicar.
export async function planDeltas(conn, businessId, deltas) {
  assertTxConn(conn);
  const planned = [];
  const insufficient = [];
  if (deltas.size === 0) return { planned, insufficient };

  const stockByVariant = await lockVariants(conn, businessId, [...deltas.keys()]);

  for (const [variantId, delta] of deltas) {
    const before = stockByVariant.get(variantId);
    const after = before + delta;
    if (after < 0) {
      insufficient.push({ variantId, available: before, requested: -delta });
    }
    planned.push({ variantId, before, after });
  }

  return { planned, insufficient };
}

// `planned` tiene que venir de planDeltas, en la misma transacción y sin faltantes.
export async function applyPlanned(conn, businessId, planned) {
  assertTxConn(conn);

  for (const { variantId, before, after } of planned) {
    await conn.query('UPDATE variants SET stock = ? WHERE id = ? AND business_id = ?', [
      after,
      variantId,
      businessId,
    ]);
    trackStockChange(conn, businessId, variantId, before, after);
  }
}

// Nada puede quedar inactivo con stock ni con entregas pendientes. `before` es el estado previo a la
// operación, leído con el producto y TODAS sus variantes bloqueados; acá se compara con el estado
// final, antes de confirmar. Con esos bloqueos no puede entrar una venta nueva de estas variantes.
export async function assertDeactivationAllowed(conn, businessId, productId, before) {
  assertTxConn(conn);
  const product = await productsRepository.findById(productId, businessId, conn);
  const variants = await variantsRepository.findByProductIds([productId], businessId, conn);
  const productOff = before.active && !product.active;
  const wasActive = new Set(before.variants.filter((v) => v.active).map((v) => v.id));
  const variantsOff = variants.filter((v) => wasActive.has(v.id) && !v.active);

  let stocked = [];
  let message = 'No se puede dar de baja algo que tiene stock';
  const totalStock = variants.reduce((sum, v) => sum + v.stock, 0);
  if (productOff && totalStock > 0) {
    // El stock de las variantes dadas de baja no se ve en la app: se las nombra para poder encontrarlo.
    const hidden = variants.filter((v) => !v.active && v.stock > 0);
    const names = await variantsRepository.findDisplayNames(hidden.map((v) => v.id), businessId, conn);
    const inactiveVariants = hidden.map((v) => ({ variantId: v.id, name: names.get(v.id), stock: v.stock }));
    stocked = [{ productId, variantId: null, name: product.name, stock: totalStock, inactiveVariants }];
    if (inactiveVariants.length > 0) {
      const list = inactiveVariants.map((v) => v.name).join(', ');
      message +=
        inactiveVariants.length === 1
          ? `. La variante dada de baja ${list} tiene stock.`
          : `. Las variantes dadas de baja ${list} tienen stock.`;
    }
  } else {
    const withStock = variantsOff.filter((v) => v.stock > 0);
    const names = await variantsRepository.findDisplayNames(withStock.map((v) => v.id), businessId, conn);
    stocked = withStock.map((v) => ({ productId, variantId: v.id, name: names.get(v.id), stock: v.stock }));
  }
  if (stocked.length > 0) {
    throw AppError.conflict(message, 'STOCK_NOT_ZERO', stocked);
  }

  const leaving = (productOff ? variants : variantsOff).map((v) => v.id);
  const pending = await salesRepository.findPendingDeliveries(businessId, leaving, conn);
  if (pending.length > 0) {
    throw AppError.conflict(
      'Este producto está en ventas pendientes de entrega. Entregalas o anulalas antes de darlo de baja.',
      'PENDING_DELIVERY',
      pending.map(({ saleId, customerName }) => ({ saleId, ref: movementRef(MOVEMENT_TYPES.SALE, saleId), customerName })),
    );
  }
}
