// Exportaciones a CSV. Salen de las mismas consultas que las pantallas, sin el paginado, y siempre con
// una cantidad fija de consultas.
import { AppError } from '../utils/AppError.js';
import { MOVEMENT_TYPES, PAYMENT_STATUS, DELIVERY_STATUS, RETURN_RESOLUTION } from '../constants/enums.js';
import { toCsv, localDateTime } from '../lib/csv.js';
import * as productsRepository from '../repositories/products-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as movementsService from './movements-service.js';
import * as productsService from './products-service.js';

export const EXPORT_MAX_ROWS = 10_000;

function assertSize(count) {
  if (count > EXPORT_MAX_ROWS) {
    throw AppError.badRequest(
      `Son demasiadas filas para exportar (máximo ${EXPORT_MAX_ROWS}). Acotá las fechas o los filtros.`,
      'EXPORT_TOO_LARGE',
      { limit: EXPORT_MAX_ROWS },
    );
  }
}

const file = (name, headers, rows) => ({
  filename: `${name}-${localDateTime(new Date()).slice(0, 10)}.csv`,
  csv: toCsv(headers, rows),
});

const amount = (value) => (value === null || value === undefined ? '' : Number(value));
const yesNo = (value) => (value ? 'sí' : 'no');
const status = (value) => (value === 'voided' ? 'Anulado' : 'Activo');

const TYPE_LABELS = {
  [MOVEMENT_TYPES.SALE]: 'Venta',
  [MOVEMENT_TYPES.STOCK_IN]: 'Compra',
  [MOVEMENT_TYPES.STOCK_OUT]: 'Egreso',
  [MOVEMENT_TYPES.RETURN]: 'Devolución',
  [MOVEMENT_TYPES.PRODUCT_CREATE]: 'Alta de producto',
  [MOVEMENT_TYPES.PRODUCT_EDIT]: 'Edición',
};

function typeLabel({ type, productActive }, resolution) {
  if (productActive === false) return 'Baja de producto';
  if (productActive === true) return 'Reactivación de producto';
  if (resolution === RETURN_RESOLUTION.EXCHANGE) return 'Cambio';
  return TYPE_LABELS[type];
}

const PAYMENT_LABELS = {
  [PAYMENT_STATUS.PENDING]: 'Pendiente',
  [PAYMENT_STATUS.PARTIAL]: 'Parcial',
  [PAYMENT_STATUS.PAID]: 'Pagado',
};

const DELIVERY_LABELS = {
  [DELIVERY_STATUS.PENDING]: 'Pendiente',
  [DELIVERY_STATUS.PARTIAL]: 'Parcial',
  [DELIVERY_STATUS.DELIVERED]: 'Entregada',
};

export async function products(businessId, filters) {
  const { total, items } = await productsRepository.search({
    ...filters,
    businessId,
    page: 1,
    limit: EXPORT_MAX_ROWS + 1,
  });
  assertSize(total);

  const variants = await variantsRepository.findByProductIds(items.map((item) => item.id), businessId);
  assertSize(variants.length);
  const values = await variantsRepository.findValuesByVariantIds(variants.map((v) => v.id), businessId);

  // Una columna por cada atributo que usa alguna variante exportada, en orden de creación.
  const attributes = [...new Map(values.map((v) => [v.attributeId, v.attributeName]))].sort(([a], [b]) => a - b);
  const valueOf = new Map(values.map((v) => [`${v.variantId}-${v.attributeId}`, v.value]));
  const byProduct = Map.groupBy(variants, (v) => v.productId);

  const rows = items.flatMap((product) =>
    (byProduct.get(product.id) ?? []).map((variant) => [
      variant.code,
      product.name,
      product.categoryName,
      ...attributes.map(([id]) => valueOf.get(`${variant.id}-${id}`) ?? ''),
      amount(variant.price),
      amount(variant.cost),
      variant.stock,
      yesNo(product.active && variant.active),
    ]),
  );

  const headers = ['codigo', 'producto', 'categoria', ...attributes.map(([, name]) => name), 'precio', 'costo', 'stock', 'activo'];
  return file('productos', headers, rows);
}

// Los mismos textos que arma el front para el historial (moviapp/src/utils/product-history.ts), sin
// recortar la lista y con los montos como pesos enteros.
function changeText({ field, variantLabel, before, after }) {
  const on = variantLabel ? ` ${variantLabel}` : '';
  switch (field) {
    case 'name':
      return `Nombre: ${before} → ${after}`;
    case 'category':
      return `Categoría: ${before ?? '—'} → ${after ?? '—'}`;
    case 'active':
      return after ? 'Producto activado' : 'Producto desactivado';
    case 'price':
      return `Precio${on}: ${amount(before)} → ${amount(after)}`;
    case 'cost':
      return `Costo${on}: ${amount(before)} → ${amount(after)}`;
    case 'stock':
      return `Stock${on}: ${before} → ${after}`;
    case 'code':
      return `Código${on}: ${before} → ${after}`;
    case 'variantActive':
      return after ? `Variante${on} activada` : `Variante${on} desactivada`;
    case 'variantAdded':
      return `Variante nueva${on}`;
    default:
      return `${field}${on}`;
  }
}

export async function productHistory(businessId, productId) {
  const history = await productsService.getHistory(businessId, productId, EXPORT_MAX_ROWS + 1);
  assertSize(history.length);

  const rows = history.map((entry) => [
    entry.ref,
    localDateTime(entry.createdAt),
    typeLabel(entry),
    status(entry.status),
    entry.userName,
    entry.units,
    entry.changes.map(changeText).join(' · '),
    entry.reason,
  ]);

  const headers = ['referencia', 'fecha', 'tipo', 'estado', 'usuario', 'unidades', 'cambios', 'motivo'];
  return file(`historial-${productId}`, headers, rows);
}

const MOVEMENT_HEADERS = [
  'referencia', 'fecha', 'tipo', 'estado', 'usuario', 'cliente', 'proveedor', 'motivo', 'total', 'saldo', 'pago',
  'entrega', 'anulado_por', 'anulado_el', 'motivo_anulacion', 'producto', 'variante', 'codigo', 'cantidad',
  'precio_unitario', 'descuento', 'por_encargo', 'entregado',
];

function movementColumns(movement, resolution) {
  const { purchase, voided } = movement;
  return [
    movement.ref,
    localDateTime(movement.createdAt),
    typeLabel(movement, resolution),
    status(movement.status),
    movement.userName,
    movement.customerName,
    purchase?.supplierName,
    movement.reason,
    amount(purchase ? purchase.total : movement.amount),
    amount(purchase ? purchase.balance : movement.balance),
    PAYMENT_LABELS[purchase ? purchase.paymentStatus : movement.paymentStatus],
    DELIVERY_LABELS[movement.deliveryStatus],
    voided?.by?.name,
    localDateTime(voided?.at),
    voided?.reason,
  ];
}

// Una fila por ítem, con los datos del movimiento repetidos. Altas y ediciones no tienen ítems: una fila.
export async function movements(businessId, filters) {
  const { total, items } = await movementsService.search(businessId, {
    ...filters,
    page: 1,
    limit: EXPORT_MAX_ROWS + 1,
  });
  assertSize(total);

  const lines = await movementsRepository.findExportItems(businessId, items.map((movement) => movement.id));
  const byMovement = Map.groupBy(lines, (line) => line.movementId);
  assertSize(items.reduce((sum, movement) => sum + (byMovement.get(movement.id)?.length ?? 1), 0));

  const values = await variantsRepository.findValuesByVariantIds([...new Set(lines.map((l) => l.variantId))], businessId);
  const labels = productsService.variantLabels(values);

  // Con collected o purchasePaid se agrega lo cobrado o pagado en el período. Va solo en la primera fila
  // de cada movimiento: así la suma de la columna es periodTotal.
  const withPeriod = Boolean(filters.collected || filters.purchasePaid);
  const periodCell = (movement, index) => (withPeriod ? [index === 0 ? amount(movement.periodAmount) : ''] : []);

  const rows = items.flatMap((movement) => {
    const own = byMovement.get(movement.id);
    if (!own) return [[...movementColumns(movement), movement.detail, '', '', '', '', '', '', '', ...periodCell(movement, 0)]];

    const isSale = movement.type === MOVEMENT_TYPES.SALE;
    return own.map((line, index) => [
      ...movementColumns(movement, line.resolution),
      line.productName,
      labels.get(line.variantId),
      line.code,
      line.quantity,
      amount(line.unitPrice),
      amount(line.discount),
      isSale ? yesNo(line.isBackorder) : '',
      isSale ? yesNo(line.isDelivered) : '',
      ...periodCell(movement, index),
    ]);
  });

  return file('movimientos', withPeriod ? [...MOVEMENT_HEADERS, 'importe_periodo'] : MOVEMENT_HEADERS, rows);
}
