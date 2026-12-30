import { pool } from '../config/db.js';
import { escapeLike } from '../utils/escapeLike.js';
import { tokenize } from '../utils/search.js';

const DETAILS_PRODUCT_ID = "CAST(JSON_UNQUOTE(JSON_EXTRACT(m.details, '$.productId')) AS UNSIGNED)";
const DETAILS_EXCHANGE_SALE_ID = "CAST(JSON_UNQUOTE(JSON_EXTRACT(m.details, '$.exchangeSaleId')) AS UNSIGNED)";

// Condición SQL "`m` no es la venta de reemplazo de un cambio": las que lo son aparecen en
// details.exchangeSaleId de alguna devolución (null en un reintegro). Lleva un parámetro: el negocio.
export const NOT_EXCHANGE_SALE = `m.id NOT IN (
  SELECT COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(r.details, '$.exchangeSaleId')) AS UNSIGNED), 0)
  FROM movements r
  WHERE r.business_id = ? AND r.type = 'return')`;

// Reintegro de la devolución `m`, 0 si no tuvo.
const REFUND_AMOUNT = "COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(m.details, '$.refundAmount')) AS DECIMAL(12,2)), 0)";

// Pagos activos del movimiento `m` hechos en [fromUtc, toUtc) (sin límite si no vienen las fechas).
function paymentsInPeriod(table, idColumn, fromUtc, toUtc) {
  const conditions = [`x.business_id = m.business_id AND x.${idColumn} = m.id AND x.status = 'active'`];
  const params = [];
  if (fromUtc) {
    conditions.push('x.created_at >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    conditions.push('x.created_at < ?');
    params.push(toUtc);
  }
  return { from: `FROM ${table} x WHERE ${conditions.join(' AND ')}`, params };
}

// Filtros de las listas de Inicio: las fechas son las del pago, no las del movimiento (salvo en las
// devoluciones, que reintegran cuando se registran). Devuelve la condición y `amount`, lo que cada fila
// aporta al total del período (con signo).
function moneyFilter({ collected, purchasePaid, fromUtc, toUtc }) {
  if (collected) {
    const paid = paymentsInPeriod('sale_payments', 'sale_id', fromUtc, toUtc);
    const dates = [];
    const dateParams = [];
    if (fromUtc) {
      dates.push('AND m.created_at >= ?');
      dateParams.push(fromUtc);
    }
    if (toUtc) {
      dates.push('AND m.created_at < ?');
      dateParams.push(toUtc);
    }
    return {
      condition: `m.status = 'active' AND (
        (m.type = 'sale' AND EXISTS (SELECT 1 ${paid.from}))
        OR (m.type = 'return' AND ${REFUND_AMOUNT} > 0 ${dates.join(' ')}))`,
      params: [...paid.params, ...dateParams],
      amount: `CASE WHEN m.type = 'return' THEN -${REFUND_AMOUNT} ELSE (SELECT COALESCE(SUM(x.amount), 0) ${paid.from}) END`,
      amountParams: paid.params,
    };
  }
  if (purchasePaid) {
    const paid = paymentsInPeriod('purchase_payments', 'purchase_id', fromUtc, toUtc);
    return {
      condition: `m.status = 'active' AND m.type = 'stock_in' AND EXISTS (SELECT 1 ${paid.from})`,
      params: paid.params,
      amount: `(SELECT COALESCE(SUM(x.amount), 0) ${paid.from})`,
      amountParams: paid.params,
    };
  }
  return null;
}

// Condición SQL "el alta de este producto está anulada", para filtrar listados de productos.
export const creationVoidedExists = (businessIdExpr, productIdExpr) => `EXISTS (
  SELECT 1 FROM movements m
  WHERE m.business_id = ${businessIdExpr} AND m.type = 'product_create' AND m.status = 'voided'
    AND ${DETAILS_PRODUCT_ID} = ${productIdExpr})`;

function mapVoided(row) {
  return {
    at: row.voided_at,
    by: row.voided_by ? { id: row.voided_by, name: row.voided_by_name } : null,
    reason: row.void_reason,
  };
}

export async function create({ businessId, userId, type, reason, details, movementRefId }, conn) {
  const [result] = await conn.query(
    'INSERT INTO movements (business_id, user_id, type, reason, details, movement_ref_id) VALUES (?, ?, ?, ?, ?, ?)',
    [businessId, userId, type, reason ?? null, details ? JSON.stringify(details) : null, movementRefId ?? null],
  );
  return result.insertId;
}

export async function createItems(businessId, movementId, items, conn) {
  if (items.length === 0) return;

  const rows = items.map((item) => [
    businessId,
    movementId,
    item.variantId,
    item.quantity,
    item.unitPrice ?? null,
    item.discount ?? '0.00',
    item.restock === false ? 0 : 1,
    item.isBackorder ? 1 : 0,
    // Entrega de cada producto (solo ventas): con usuario = entregado ahora; sin usuario = pendiente.
    item.deliveredBy ? 1 : 0,
    item.deliveredBy ?? null,
    item.deliveredBy ?? null,
  ]);
  const placeholders = rows
    .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? IS NULL, NULL, CURRENT_TIMESTAMP), ?)')
    .join(', ');
  const params = rows.flat();

  await conn.query(
    `INSERT INTO movement_items (business_id, movement_id, variant_id, quantity, unit_price, discount, restock, is_backorder, is_delivered, delivered_at, delivered_by)
     VALUES ${placeholders}`,
    params,
  );
}

// La venta tiene que estar bloqueada.
export async function markItemsDelivered(itemIds, movementId, businessId, userId, conn) {
  await conn.query(
    `UPDATE movement_items SET is_delivered = 1, delivered_at = CURRENT_TIMESTAMP, delivered_by = ?
     WHERE business_id = ? AND movement_id = ? AND is_delivered = 0
       AND id IN (${itemIds.map(() => '?').join(',')})`,
    [userId, businessId, movementId, ...itemIds],
  );
}

export async function updateDetails(id, businessId, details, conn) {
  await conn.query('UPDATE movements SET details = ? WHERE id = ? AND business_id = ?', [
    JSON.stringify(details),
    id,
    businessId,
  ]);
}

export async function findByIdForUpdate(id, businessId, conn) {
  const [rows] = await conn.query(
    'SELECT id, type, status, details FROM movements WHERE business_id = ? AND id = ? LIMIT 1 FOR UPDATE',
    [businessId, id],
  );
  return rows[0] ?? null;
}

export async function markVoided(id, businessId, { userId, reason, at }, conn) {
  await conn.query(
    `UPDATE movements SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ?
     WHERE id = ? AND business_id = ?`,
    [at, userId, reason, id, businessId],
  );
}

export async function markActive(id, businessId, conn) {
  await conn.query(
    `UPDATE movements SET status = 'active', voided_at = NULL, voided_by = NULL, void_reason = NULL
     WHERE id = ? AND business_id = ?`,
    [id, businessId],
  );
}

// Movimientos activos que tocan el producto, sin contar `excludeId`. Las ediciones se
// reconocen por details.productId (pueden no tener items) y el resto por sus items.
export async function hasOtherActiveMovements(businessId, productId, excludeId, conn) {
  const [rows] = await conn.query(
    `SELECT 1 FROM movements m
     WHERE m.business_id = ? AND m.status = 'active' AND m.id <> ?
       AND (
         ${DETAILS_PRODUCT_ID} = ?
         OR EXISTS (
           SELECT 1 FROM movement_items mi
           JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
           WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND v.product_id = ?
         )
       )
     LIMIT 1`,
    [businessId, excludeId, productId, productId],
  );
  return rows.length > 0;
}

export async function hasLaterActiveEdit(businessId, productId, movementId, conn) {
  const [rows] = await conn.query(
    `SELECT 1 FROM movements m
     WHERE m.business_id = ? AND m.type = 'product_edit' AND m.status = 'active' AND m.id > ?
       AND ${DETAILS_PRODUCT_ID} = ?
     LIMIT 1`,
    [businessId, movementId, productId],
  );
  return rows.length > 0;
}

// Ediciones e ingresos que tocan estas variantes, activos y anulados, del más viejo al más nuevo.
// Son los únicos movimientos que cambian el costo o el precio.
export async function findCostAndPriceHistory(businessId, productIds, variantIds, conn) {
  const products = productIds.map(() => '?').join(',');
  const variants = variantIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT m.id, m.type, m.status, m.details FROM movements m
     WHERE m.business_id = ? AND (
       (m.type = 'product_edit' AND ${DETAILS_PRODUCT_ID} IN (${products}))
       OR (m.type = 'stock_in' AND EXISTS (
         SELECT 1 FROM movement_items mi
         WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND mi.variant_id IN (${variants})
       ))
     )
     ORDER BY m.id`,
    [businessId, ...productIds, ...variantIds],
  );
  return rows;
}

// Ids de las devoluciones activas de una venta (vacío si no tiene).
export async function findActiveReturnIds(businessId, saleId, conn) {
  const [rows] = await conn.query(
    `SELECT m.id FROM movements m
     WHERE m.business_id = ? AND m.type = 'return' AND m.status = 'active' AND m.movement_ref_id = ?
     ORDER BY m.id`,
    [businessId, saleId],
  );
  return rows.map((row) => row.id);
}

// Si la venta nació de un cambio: alguna devolución la nombra en details.exchangeSaleId.
// Con `activeOnly` solo cuentan las devoluciones activas.
// Devuelve los ids de esas devoluciones (vacío si la venta no nació de un cambio).
export async function findExchangeReturnIds(businessId, saleId, { activeOnly }, conn) {
  const [rows] = await conn.query(
    `SELECT m.id FROM movements m
     WHERE m.business_id = ? AND m.type = 'return' ${activeOnly ? "AND m.status = 'active'" : ''}
       AND ${DETAILS_EXCHANGE_SALE_ID} = ?
     ORDER BY m.id`,
    [businessId, saleId],
  );
  return rows.map((row) => row.id);
}

export async function isProductCreationVoided(businessId, productId, conn) {
  const [rows] = await conn.query(
    `SELECT 1 FROM movements m
     WHERE m.business_id = ? AND m.type = 'product_create' AND m.status = 'voided'
       AND ${DETAILS_PRODUCT_ID} = ?
     LIMIT 1`,
    [businessId, productId],
  );
  return rows.length > 0;
}

export async function findById(id, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT m.id, m.type, m.status, m.reason, m.details, m.created_at,
            m.user_id, u.name AS user_name,
            m.voided_at, m.voided_by, vb.name AS voided_by_name, m.void_reason
     FROM movements m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN users vb ON vb.id = m.voided_by
     WHERE m.business_id = ? AND m.id = ?
     LIMIT 1`,
    [businessId, id],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    type: row.type,
    status: row.status,
    reason: row.reason,
    details: row.details,
    createdAt: row.created_at,
    user: { id: row.user_id, name: row.user_name },
    voided: row.status === 'voided' ? mapVoided(row) : null,
    audit: row.details?.audit ?? [],
  };
}

export async function findItemsByMovementId(movementId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT mi.id, mi.variant_id, mi.quantity, mi.unit_price, mi.discount, mi.restock, mi.is_backorder, mi.is_delivered,
            mi.delivered_at, v.code, v.product_id, p.name AS product_name, mi.delivered_by, du.name AS delivered_by_name
     FROM movement_items mi
     JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
     JOIN products p ON p.business_id = mi.business_id AND p.id = v.product_id
     LEFT JOIN users du ON du.id = mi.delivered_by
     WHERE mi.business_id = ? AND mi.movement_id = ?
     ORDER BY mi.id`,
    [businessId, movementId],
  );

  return rows.map((row) => ({
    variantId: row.variant_id,
    code: row.code,
    productId: row.product_id,
    productName: row.product_name,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    discount: row.discount,
    restock: Boolean(row.restock),
    id: row.id,
    isBackorder: Boolean(row.is_backorder),
    isDelivered: Boolean(row.is_delivered),
    deliveredAt: row.delivered_at,
    deliveredBy: row.delivered_by ? { id: row.delivered_by, name: row.delivered_by_name } : null,
  }));
}

const LIKE_ESCAPE = "ESCAPE '\\\\'";
const REF_RE = /^([cvdiep])-?(\d{1,10})$/i;
const REF_TYPES = {
  v: ['sale'],
  d: ['return'],
  c: ['stock_in'],
  i: ['stock_in'],
  e: ['stock_out'],
  p: ['product_create', 'product_edit'],
};

// "LIKE" por inicio de palabra (igual que la búsqueda de productos): `col` empieza con el texto o lo
// tiene después de un espacio. Mayúsculas y tildes las resuelve la collation de la base.
function wordStart(column, escaped, params) {
  params.push(`${escaped}%`, `% ${escaped}%`);
  return `(${column} LIKE ? ${LIKE_ESCAPE} OR ${column} LIKE ? ${LIKE_ESCAPE})`;
}

// Una condición por palabra de `q` (todas tienen que cumplirse). Una palabra coincide con: la
// referencia (V-0249, 249), el cliente, el nombre de un producto del movimiento, el prefijo de un
// código, un valor de atributo o, en las anulaciones, el motivo.
function queryConditions(q, conditions, params) {
  for (const token of tokenize(q)) {
    const escaped = escapeLike(token);
    const parts = [];

    const ref = REF_RE.exec(token);
    if (ref) {
      const types = REF_TYPES[ref[1].toLowerCase()];
      parts.push(`(m.id = ? AND m.type IN (${types.map(() => '?').join(',')}))`);
      params.push(Number(ref[2]), ...types);
    } else if (/^\d{1,10}$/.test(token)) {
      parts.push('m.id = ?');
      params.push(Number(token));
    }

    parts.push(wordStart('s.customer_name', escaped, params));
    parts.push(wordStart('m.void_reason', escaped, params));

    const itemMatch = [wordStart('p.name', escaped, params), `v.code LIKE ? ${LIKE_ESCAPE}`];
    params.push(`${escaped}%`);
    itemMatch.push(
      `EXISTS (SELECT 1 FROM variant_values vv
               JOIN attribute_values av ON av.business_id = vv.business_id AND av.id = vv.attribute_value_id
               WHERE vv.business_id = v.business_id AND vv.variant_id = v.id AND ${wordStart('av.value', escaped, params)})`,
    );
    parts.push(
      `EXISTS (SELECT 1 FROM movement_items mi
               JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
               JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
               WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND (${itemMatch.join(' OR ')}))`,
    );
    // Alta y edición de producto: el producto está en details, no en los items.
    parts.push(
      `EXISTS (SELECT 1 FROM products dp
               WHERE dp.business_id = m.business_id AND dp.id = ${DETAILS_PRODUCT_ID}
                 AND ${wordStart('dp.name', escaped, params)})`,
    );

    conditions.push(`(${parts.join(' OR ')})`);
  }
}

// Filtros del historial y de la papelera. `status`: active | voided | all.
export async function search(
  businessId,
  { type, status, fromUtc, toUtc, userId, variantId, productId, q, page, limit, collected, purchasePaid, excludeExchange },
  conn = pool,
) {
  const conditions = ['m.business_id = ?'];
  const params = [businessId];

  if (status !== 'all') {
    conditions.push('m.status = ?');
    params.push(status);
  }
  if (type === 'product') {
    conditions.push("m.type IN ('product_create', 'product_edit')");
  } else if (type === 'pending') {
    // Venta activa que no está pagada por completo o no se entregó (decisión 12).
    conditions.push("m.type = 'sale' AND m.status = 'active' AND (s.payment_status <> 'paid' OR s.delivery_status <> 'delivered')");
  } else if (type === 'purchase_unpaid') {
    // Compra activa con algo sin pagar. Compara montos y no el estado: una mercadería de $0 no es deuda.
    conditions.push(`m.type = 'stock_in' AND m.status = 'active' AND (
      pu.paid_amount < pu.goods_total
      OR EXISTS (SELECT 1 FROM purchase_extra_costs pec
                 WHERE pec.business_id = m.business_id AND pec.purchase_id = m.id AND pec.paid_amount < pec.amount)
    )`);
  } else if (type) {
    conditions.push('m.type = ?');
    params.push(type);
  }
  const money = moneyFilter({ collected, purchasePaid, fromUtc, toUtc });
  if (money) {
    conditions.push(money.condition);
    params.push(...money.params);
  } else {
    if (fromUtc) {
      conditions.push('m.created_at >= ?');
      params.push(fromUtc);
    }
    if (toUtc) {
      conditions.push('m.created_at < ?');
      params.push(toUtc);
    }
  }
  if (excludeExchange) {
    conditions.push(NOT_EXCHANGE_SALE);
    params.push(businessId);
  }
  if (userId) {
    conditions.push('m.user_id = ?');
    params.push(userId);
  }
  if (variantId) {
    conditions.push(
      `(
        EXISTS (
          SELECT 1 FROM movement_items mi
          WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND mi.variant_id = ?
        )
        OR JSON_CONTAINS(JSON_EXTRACT(m.details, '$.stockChanges'), JSON_OBJECT('variantId', ?))
      )`,
    );
    params.push(variantId, variantId);
  }
  if (productId) {
    // Los mismos movimientos que el historial del producto: su alta y ediciones (details) y todo
    // movimiento con ítems de alguna de sus variantes.
    conditions.push(
      `(
        ${DETAILS_PRODUCT_ID} = ?
        OR EXISTS (
          SELECT 1 FROM movement_items mi
          JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
          WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND v.product_id = ?
        )
      )`,
    );
    params.push(productId, productId);
  }
  if (q) queryConditions(q, conditions, params);

  const from = `FROM movements m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN users vb ON vb.id = m.voided_by
     LEFT JOIN sales s ON s.business_id = m.business_id AND s.movement_id = m.id
     LEFT JOIN purchases pu ON pu.business_id = m.business_id AND pu.movement_id = m.id
     WHERE ${conditions.join(' AND ')}`;

  // periodTotal es de todo lo filtrado, no solo de la página.
  const [countRows] = await conn.query(
    money
      ? `SELECT COUNT(*) AS total, CAST(COALESCE(SUM(${money.amount}), 0) AS DECIMAL(20,2)) AS period_total ${from}`
      : `SELECT COUNT(*) AS total ${from}`,
    money ? [...money.amountParams, ...params] : params,
  );

  const offset = (page - 1) * limit;
  const [rows] = await conn.query(
    `SELECT m.id, m.type, m.status, m.reason, m.details, m.created_at, m.user_id, u.name AS user_name,
            m.voided_at, m.voided_by, vb.name AS voided_by_name, m.void_reason,
            s.customer_name, s.total AS sale_total, s.paid_amount, s.payment_status, s.delivery_status,
            pu.movement_id AS purchase_id, pu.supplier_name,
            pu.goods_total + (SELECT COALESCE(SUM(pec.amount), 0) FROM purchase_extra_costs pec
              WHERE pec.business_id = m.business_id AND pec.purchase_id = m.id) AS purchase_total,
            pu.paid_amount + (SELECT COALESCE(SUM(pec.paid_amount), 0) FROM purchase_extra_costs pec
              WHERE pec.business_id = m.business_id AND pec.purchase_id = m.id) AS purchase_paid
            ${money ? `, CAST(${money.amount} AS DECIMAL(20,2)) AS period_amount` : ''}
     ${from}
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ? OFFSET ?`,
    [...(money?.amountParams ?? []), ...params, limit, offset],
  );

  return {
    total: countRows[0].total,
    ...(money ? { periodTotal: countRows[0].period_total } : {}),
    rows: rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      reason: row.reason,
      details: typeof row.details === 'string' ? JSON.parse(row.details) : row.details,
      createdAt: row.created_at,
      user: { id: row.user_id, name: row.user_name },
      sale: row.payment_status
        ? {
            customerName: row.customer_name,
            total: row.sale_total,
            paidAmount: row.paid_amount,
            paymentStatus: row.payment_status,
            deliveryStatus: row.delivery_status,
          }
        : null,
      purchase: row.purchase_id
        ? { supplierName: row.supplier_name, total: String(row.purchase_total), paidAmount: String(row.purchase_paid) }
        : null,
      ...(row.status === 'voided' ? { voided: mapVoided(row) } : {}),
      ...(money ? { periodAmount: row.period_amount } : {}),
    })),
  };
}

// Ítems de varios movimientos en una sola consulta (con `restock`, que decide si volvieron al stock).
export async function findItemsByMovementIds(businessId, movementIds, conn = pool) {
  if (movementIds.length === 0) return new Map();

  const placeholders = movementIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT movement_id, variant_id, quantity, restock, is_backorder, is_delivered
     FROM movement_items
     WHERE business_id = ? AND movement_id IN (${placeholders})
     ORDER BY movement_id, id`,
    [businessId, ...movementIds],
  );

  const byMovement = new Map();
  for (const row of rows) {
    const list = byMovement.get(row.movement_id) ?? [];
    list.push({
      variantId: row.variant_id,
      quantity: row.quantity,
      restock: Boolean(row.restock),
      isBackorder: Boolean(row.is_backorder),
      isDelivered: Boolean(row.is_delivered),
    });
    byMovement.set(row.movement_id, list);
  }
  return byMovement;
}

// Ítems para exportar: con el producto, el código y el precio de cada uno. `resolution` distingue un
// cambio de una devolución con reintegro.
export async function findExportItems(businessId, movementIds, conn = pool) {
  if (movementIds.length === 0) return [];

  const placeholders = movementIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT mi.movement_id, mi.variant_id, mi.quantity, mi.unit_price, mi.discount, mi.is_backorder, mi.is_delivered,
            v.code, p.name AS product_name, JSON_UNQUOTE(JSON_EXTRACT(m.details, '$.resolution')) AS resolution
     FROM movement_items mi
     JOIN movements m ON m.business_id = mi.business_id AND m.id = mi.movement_id
     JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
     JOIN products p ON p.business_id = v.business_id AND p.id = v.product_id
     WHERE mi.business_id = ? AND mi.movement_id IN (${placeholders})
     ORDER BY mi.movement_id, mi.id`,
    [businessId, ...movementIds],
  );

  return rows.map((row) => ({
    movementId: row.movement_id,
    variantId: row.variant_id,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    discount: row.discount,
    isBackorder: Boolean(row.is_backorder),
    isDelivered: Boolean(row.is_delivered),
    code: row.code,
    productName: row.product_name,
    resolution: row.resolution,
  }));
}

export async function getItemsAggregates(businessId, movementIds, conn = pool) {
  if (movementIds.length === 0) return new Map();

  const placeholders = movementIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT movement_id, COUNT(*) AS items_count, SUM(quantity) AS total_quantity, MIN(is_backorder) AS all_backorder
     FROM movement_items
     WHERE business_id = ? AND movement_id IN (${placeholders})
     GROUP BY movement_id`,
    [businessId, ...movementIds],
  );

  return new Map(
    rows.map((row) => [row.movement_id, { itemsCount: row.items_count, totalQuantity: row.total_quantity, allBackorder: Boolean(row.all_backorder) }]),
  );
}

export async function findCreatedAt(id, businessId, conn = pool) {
  const [rows] = await conn.query('SELECT created_at FROM movements WHERE business_id = ? AND id = ? LIMIT 1', [
    businessId,
    id,
  ]);
  return rows[0]?.created_at ?? null;
}

// Fecha del movimiento de alta del producto (aunque esté anulado).
export async function findProductCreatedAt(businessId, productId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT m.created_at FROM movements m
     WHERE m.business_id = ? AND m.type = 'product_create' AND ${DETAILS_PRODUCT_ID} = ?
     ORDER BY m.id ASC LIMIT 1`,
    [businessId, productId],
  );
  return rows[0]?.created_at ?? null;
}

// Unidades del producto vendidas en [fromUtc, toUtc) en ventas no anuladas, y unidades devueltas de
// esas mismas ventas por devoluciones NO anuladas (sin importar cuándo se devolvieron).
export async function soldAndReturnedUnits(businessId, productId, fromUtc, toUtc, conn = pool) {
  const [[sold]] = await conn.query(
    `SELECT COALESCE(SUM(mi.quantity), 0) AS units
     FROM movements m
     JOIN movement_items mi ON mi.business_id = m.business_id AND mi.movement_id = m.id
     JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
     WHERE m.business_id = ? AND m.type = 'sale' AND m.status = 'active'
       AND m.created_at >= ? AND m.created_at < ? AND v.product_id = ?`,
    [businessId, fromUtc, toUtc, productId],
  );
  const [[returned]] = await conn.query(
    `SELECT COALESCE(SUM(mi.quantity), 0) AS units
     FROM movements r
     JOIN movements m ON m.business_id = r.business_id AND m.id = r.movement_ref_id
     JOIN movement_items mi ON mi.business_id = r.business_id AND mi.movement_id = r.id
     JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
     WHERE r.business_id = ? AND r.type = 'return' AND r.status = 'active'
       AND m.type = 'sale' AND m.status = 'active'
       AND m.created_at >= ? AND m.created_at < ? AND v.product_id = ?`,
    [businessId, fromUtc, toUtc, productId],
  );
  return { sold: Number(sold.units), returned: Number(returned.units) };
}

// Últimos movimientos que tocan al producto: su alta y sus ediciones (por details.productId) y
// todo movimiento con ítems de alguna de sus variantes. Más nuevos primero.
export async function findProductHistory(businessId, productId, limit, conn = pool) {
  const [rows] = await conn.query(
    `SELECT m.id, m.type, m.status, m.reason, m.details, m.created_at, m.user_id, u.name AS user_name
     FROM movements m
     JOIN users u ON u.id = m.user_id
     WHERE m.business_id = ?
       AND (
         (m.type IN ('product_create', 'product_edit') AND ${DETAILS_PRODUCT_ID} = ?)
         OR EXISTS (
           SELECT 1 FROM movement_items mi
           JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
           WHERE mi.business_id = m.business_id AND mi.movement_id = m.id AND v.product_id = ?
         )
       )
     ORDER BY m.id DESC
     LIMIT ?`,
    [businessId, productId, productId, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    status: row.status,
    reason: row.reason,
    details: typeof row.details === 'string' ? JSON.parse(row.details) : row.details,
    createdAt: row.created_at,
    userId: row.user_id,
    userName: row.user_name,
  }));
}

// Ítems de esos movimientos que son de variantes del producto, para calcular las unidades.
export async function findProductItems(businessId, productId, movementIds, conn = pool) {
  if (movementIds.length === 0) return [];
  const placeholders = movementIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT mi.movement_id, mi.variant_id, mi.quantity, mi.restock, mi.is_backorder, mi.is_delivered
     FROM movement_items mi
     JOIN variants v ON v.business_id = mi.business_id AND v.id = mi.variant_id
     WHERE mi.business_id = ? AND v.product_id = ? AND mi.movement_id IN (${placeholders})`,
    [businessId, productId, ...movementIds],
  );
  return rows.map((row) => ({
    movementId: row.movement_id,
    variantId: row.variant_id,
    quantity: row.quantity,
    restock: Boolean(row.restock),
    isBackorder: Boolean(row.is_backorder),
    isDelivered: Boolean(row.is_delivered),
  }));
}
